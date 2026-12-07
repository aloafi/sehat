
alter table app.dataset
  add column if not exists modified_after_approval boolean not null default false,
  add column if not exists edited_at timestamptz,
  add column if not exists edited_by uuid;

-- Re-derive each column's type/distinct/filled from the stored rows; keeps people's corrections (display, role, …).
create or replace function private.dataset_recompute(p_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_cols jsonb; v_out jsonb := '[]'::jsonb; c jsonb; nm text; nn int; nnum int; ndate int; ndist int; v_type text;
begin
  select columns into v_cols from app.dataset where id = p_id;
  for c in select value from jsonb_array_elements(v_cols) loop
    nm := c ->> 'name';
    select count(*) filter (where x is not null and btrim(x) <> ''),
           count(*) filter (where btrim(x) ~ '^-?[0-9]+(\.[0-9]+)?$'),
           count(*) filter (where btrim(x) ~ '^[0-9]{4}-(0[1-9]|1[0-2])(-[0-3][0-9])?$'),
           count(distinct btrim(x)) filter (where x is not null and btrim(x) <> '')
      into nn, nnum, ndate, ndist
      from (select r.data ->> nm as x from app.dataset_row r where r.dataset_id = p_id) s;
    v_type := case when nn = 0 then 'empty' when ndate = nn then 'date' when nnum = nn then 'number' when ndist <= 60 then 'category' else 'text' end;
    v_out := v_out || jsonb_build_array(c || jsonb_build_object('type', v_type, 'distinct', ndist, 'filled', nn));
  end loop;
  update app.dataset set columns = v_out, row_count = (select count(*) from app.dataset_row r where r.dataset_id = p_id) where id = p_id;
  return v_out;
end $$;
revoke all on function private.dataset_recompute(uuid) from public, anon, authenticated;

/*
 Edit stored data: delete rows, delete/rename/add columns, change a cell.
 Every op is validated; new values pass the same personal-data scan as uploads.
 A published dataset stays visible but is flagged «عُدّلت بعد الاعتماد» until another approver accepts the change.
*/
create or replace function public.api_edit_dataset(p_id uuid, p_ops jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  d record; op jsonb; k text; nm text; nm2 text; v_cols jsonb; v_names text[]; v_n int := 0; v_summary jsonb := '[]'::jsonb;
  v_pii text; v_vals jsonb; v_def jsonb; v_rows int; v_deleted int;
begin
  perform private.require_any(array['report_editor','data_steward','platform_admin']::app.role_name[]);
  select * into d from app.dataset where id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) = 0 or jsonb_array_length(p_ops) > 50 then raise exception 'قائمة التعديلات غير صالحة'; end if;

  for op in select value from jsonb_array_elements(p_ops) loop
    k := op ->> 'k';
    select columns into v_cols from app.dataset where id = p_id;
    select array_agg(c ->> 'name') into v_names from jsonb_array_elements(v_cols) c;

    if k = 'delete_rows' then
      if jsonb_typeof(op -> 'rows') <> 'array' then raise exception 'صفوف غير صالحة'; end if;
      delete from app.dataset_row r where r.dataset_id = p_id and r.row_no in (select (x #>> '{}')::int from jsonb_array_elements(op -> 'rows') x);
      get diagnostics v_deleted = row_count;
      if not exists (select 1 from app.dataset_row r where r.dataset_id = p_id) then raise exception 'لا يمكن حذف كل الصفوف؛ احذفي مجموعة البيانات بدلاً من ذلك'; end if;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'count', v_deleted));

    elsif k = 'delete_column' then
      nm := op ->> 'col';
      if not nm = any(v_names) then raise exception 'العمود «%» غير موجود', nm; end if;
      if cardinality(v_names) <= 1 then raise exception 'لا يمكن حذف العمود الوحيد'; end if;
      update app.dataset_row r set data = r.data - nm where r.dataset_id = p_id;
      update app.dataset set columns = (select jsonb_agg(c order by o) from jsonb_array_elements(v_cols) with ordinality t(c, o) where c ->> 'name' <> nm) where id = p_id;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm));

    elsif k = 'rename_column' then
      nm := op ->> 'col'; nm2 := btrim(coalesce(op ->> 'to', ''));
      if not nm = any(v_names) then raise exception 'العمود «%» غير موجود', nm; end if;
      if nm2 = '' or length(nm2) > 60 then raise exception 'اسم العمود غير صالح'; end if;
      if nm2 = any(v_names) and nm2 <> nm then raise exception 'يوجد عمود بالاسم «%»', nm2; end if;
      if private.pii_header(nm2) then raise exception 'اسم العمود يوحي ببيانات شخصية: %', nm2; end if;
      update app.dataset_row r set data = (r.data - nm) || jsonb_build_object(nm2, r.data -> nm) where r.dataset_id = p_id;
      update app.dataset set columns = (select jsonb_agg(case when c ->> 'name' = nm then (c - 'display') || jsonb_build_object('name', nm2) else c end order by o) from jsonb_array_elements(v_cols) with ordinality t(c, o)) where id = p_id;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm, 'to', nm2));

    elsif k = 'add_column' then
      nm := btrim(coalesce(op ->> 'name', ''));
      if nm = '' or length(nm) > 60 then raise exception 'اسم العمود غير صالح'; end if;
      if nm = any(v_names) then raise exception 'يوجد عمود بالاسم «%»', nm; end if;
      if cardinality(v_names) >= 50 then raise exception 'الحد الأقصى 50 عموداً'; end if;
      if private.pii_header(nm) then raise exception 'اسم العمود يوحي ببيانات شخصية: %', nm; end if;
      v_vals := coalesce(op -> 'values', '{}'::jsonb);
      v_def := coalesce(op -> 'default', 'null'::jsonb);
      if jsonb_typeof(v_vals) <> 'object' then raise exception 'قيم غير صالحة'; end if;
      if jsonb_typeof(v_def) not in ('string', 'number', 'null') then raise exception 'قيمة افتراضية غير صالحة'; end if;
      select private.pii_value(e.value #>> '{}') into v_pii from jsonb_each(v_vals || jsonb_build_object('_d', v_def)) e
        where jsonb_typeof(e.value) in ('string', 'number') and private.pii_value(e.value #>> '{}') is not null limit 1;
      if v_pii is not null then raise exception 'القيم الجديدة تحتوي بيانات شخصية: %', v_pii; end if;
      update app.dataset_row r set data = r.data || jsonb_build_object(nm, coalesce(v_vals -> (r.row_no::text), v_def)) where r.dataset_id = p_id;
      update app.dataset set columns = v_cols || jsonb_build_array(jsonb_build_object('name', nm, 'added', true)) where id = p_id;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm, 'formula', op -> 'formula'));

    elsif k = 'set_cell' then
      nm := op ->> 'col';
      if not nm = any(v_names) then raise exception 'العمود «%» غير موجود', nm; end if;
      if jsonb_typeof(coalesce(op -> 'value', 'null'::jsonb)) not in ('string', 'number', 'null') then raise exception 'قيمة غير صالحة'; end if;
      if jsonb_typeof(op -> 'value') in ('string', 'number') and private.pii_value(op ->> 'value') is not null then raise exception 'القيمة تحتوي بيانات شخصية'; end if;
      update app.dataset_row r set data = r.data || jsonb_build_object(nm, op -> 'value') where r.dataset_id = p_id and r.row_no = (op ->> 'row')::int;
      get diagnostics v_rows = row_count;
      if v_rows = 0 then raise exception 'الصف غير موجود'; end if;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm, 'row', op -> 'row'));

    else
      raise exception 'تعديل غير معروف: %', k;
    end if;
    v_n := v_n + 1;
  end loop;

  v_cols := private.dataset_recompute(p_id);
  update app.dataset set viz = null, edited_at = now(), edited_by = (select auth.uid()),
    modified_after_approval = (status = 'published') or modified_after_approval
  where id = p_id;
  -- cached chart readings may now be wrong; they are regenerated on demand
  delete from app.ai_insight;
  perform private.log('dataset.edited', 'dataset', p_id::text, jsonb_build_object('ops', v_summary, 'was_published', d.status = 'published'));
  return jsonb_build_object('ok', true, 'columns', v_cols, 'rows', (select row_count from app.dataset where id = p_id), 'flagged', d.status = 'published');
end $function$;

-- Another approver confirms the edits made after approval.
create or replace function public.api_accept_dataset_edit(p_id uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare d record;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  select * into d from app.dataset where id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if not d.modified_after_approval then return jsonb_build_object('ok', true); end if;
  if d.edited_by = (select auth.uid()) then raise exception 'يعتمد التعديل معتمِد غير الذي عدّل البيانات' using errcode = '42501'; end if;
  update app.dataset set modified_after_approval = false, reviewed_by = (select auth.uid()), reviewed_at = now() where id = p_id;
  perform private.log('dataset.edit_accepted', 'dataset', p_id::text, jsonb_build_object('name', d.name));
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.api_datasets()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare v_all boolean; v_appr boolean;
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  v_all := private.has_any_role(array['report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  v_appr := private.has_any_role(array['approver']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'name', d.name, 'description', d.description, 'file', d.source_file, 'status', d.status,
      'folder', coalesce(d.folder, 'عام'), 'sheet', d.sheet,
      'rows', d.row_count, 'columns', d.columns, 'synthetic', d.is_synthetic, 'created_at', d.created_at,
      'created_by', coalesce(pc.email, 'النظام'), 'reviewed_by', pr.email, 'reviewed_at', d.reviewed_at, 'note', d.review_note,
      'has_viz', d.viz is not null, 'mine', d.created_by = (select auth.uid()),
      'modified', d.modified_after_approval, 'edited_at', d.edited_at, 'edited_by', pe.email,
      'can_accept_edit', v_appr and d.modified_after_approval and d.edited_by is distinct from (select auth.uid()),
      'can_delete', private.has_any_role(array['platform_admin']::app.role_name[]) or (d.created_by = (select auth.uid()) and d.status <> 'published'),
      'can_review', v_appr and d.status = 'submitted' and d.created_by is distinct from (select auth.uid()))
    order by d.folder, d.created_at desc)
    from app.dataset d
    left join app.profile pc on pc.user_id = d.created_by
    left join app.profile pr on pr.user_id = d.reviewed_by
    left join app.profile pe on pe.user_id = d.edited_by
    where v_all or d.status = 'published'), '[]'::jsonb);
end $function$;

revoke all on function public.api_edit_dataset(uuid, jsonb) from public, anon;
revoke all on function public.api_accept_dataset_edit(uuid) from public, anon;
grant execute on function public.api_edit_dataset(uuid, jsonb) to authenticated;
grant execute on function public.api_accept_dataset_edit(uuid) to authenticated;
