
alter table app.dataset add column if not exists folder text, add column if not exists sheet text;
update app.dataset set folder = case when is_synthetic then 'بيانات تجريبية'
  else coalesce(nullif(btrim(regexp_replace(coalesce(source_file, ''), '\.(xlsx|csv)$', '', 'i')), ''), 'عام') end
where folder is null;
create index if not exists dataset_folder_idx on app.dataset(folder);

drop function if exists public.api_submit_dataset(text, text, text, text[], jsonb, boolean);
create or replace function public.api_submit_dataset(p_name text, p_description text, p_file text, p_columns text[], p_rows jsonb, p_attest boolean, p_folder text default null, p_sheet text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_id uuid; v_n int; v_pii jsonb; v_cols jsonb := '[]'::jsonb; c text;
  nn int; nnum int; ndate int; ndist int; v_type text; v_extra text; v_folder text;
begin
  perform private.require_any(array['report_editor','data_steward']::app.role_name[]);
  if not coalesce(p_attest, false) then raise exception 'يلزم تأكيد أن الملف بيانات مجمّعة لا سجلات أفراد'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'اسم مجموعة البيانات مطلوب'; end if;
  if p_columns is null or cardinality(p_columns) = 0 or cardinality(p_columns) > 50 then raise exception 'عدد الأعمدة يجب أن يكون بين 1 و50'; end if;
  if exists (select 1 from unnest(p_columns) x where btrim(x) = '' or length(x) > 60) then raise exception 'أسماء الأعمدة غير صالحة'; end if;
  if (select count(distinct x) from unnest(p_columns) x) <> cardinality(p_columns) then raise exception 'أسماء الأعمدة مكررة'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'صيغة الصفوف غير صالحة'; end if;
  v_n := jsonb_array_length(p_rows);
  if v_n = 0 or v_n > 10000 then raise exception 'عدد الصفوف يجب أن يكون بين 1 و10000'; end if;
  v_folder := left(coalesce(nullif(btrim(p_folder), ''), nullif(btrim(regexp_replace(coalesce(p_file, ''), '\.(xlsx|csv)$', '', 'i')), ''), 'عام'), 120);

  select string_agg(distinct k, '، ') into v_extra
  from jsonb_array_elements(p_rows) r, jsonb_object_keys(case when jsonb_typeof(r) = 'object' then r else '{}'::jsonb end) k
  where not (k = any(p_columns));
  if v_extra is not null then raise exception 'أعمدة غير مُعلنة في الصفوف: %', left(v_extra, 200); end if;

  select coalesce(jsonb_agg(distinct f), '[]'::jsonb) into v_pii from (
    select 'عمود يُشتبه أنه بيانات شخصية: ' || x as f from unnest(p_columns) x where private.pii_header(x)
    union all
    select private.pii_value(e.value #>> '{}') from jsonb_array_elements(p_rows) r, jsonb_each(r) e
    where jsonb_typeof(e.value) in ('string','number') and private.pii_value(e.value #>> '{}') is not null
  ) s where f is not null;

  if jsonb_array_length(v_pii) > 0 then
    perform private.log('dataset.quarantined', 'dataset', null, jsonb_build_object('name', p_name, 'rows', v_n, 'findings', v_pii));
    return jsonb_build_object('status', 'rejected', 'quarantined', true, 'findings', v_pii);
  end if;

  foreach c in array p_columns loop
    select count(*) filter (where x is not null and btrim(x) <> ''),
           count(*) filter (where btrim(x) ~ '^-?[0-9]+(\.[0-9]+)?$'),
           count(*) filter (where btrim(x) ~ '^[0-9]{4}-(0[1-9]|1[0-2])(-[0-3][0-9])?$'),
           count(distinct btrim(x)) filter (where x is not null and btrim(x) <> '')
    into nn, nnum, ndate, ndist
    from (select r ->> c as x from jsonb_array_elements(p_rows) r) s;
    v_type := case
      when nn = 0 then 'empty'
      when ndate = nn then 'date'
      when nnum = nn then 'number'
      when ndist <= 60 then 'category'
      else 'text' end;
    v_cols := v_cols || jsonb_build_array(jsonb_build_object('name', c, 'type', v_type, 'distinct', ndist, 'filled', nn));
  end loop;

  insert into app.dataset(name, description, source_file, created_by, status, columns, row_count, attested_aggregate, folder, sheet)
  values (btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), left(p_file, 200), (select auth.uid()), 'submitted', v_cols, v_n, true, v_folder, left(nullif(btrim(coalesce(p_sheet, '')), ''), 120))
  returning id into v_id;

  insert into app.dataset_row(dataset_id, row_no, data)
  select v_id, t.rn::int, t.obj from jsonb_array_elements(p_rows) with ordinality as t(obj, rn);

  perform private.log('dataset.submitted', 'dataset', v_id::text, jsonb_build_object('name', p_name, 'rows', v_n, 'columns', cardinality(p_columns), 'folder', v_folder, 'sheet', p_sheet));
  return jsonb_build_object('status', 'submitted', 'quarantined', false, 'id', v_id, 'columns', v_cols, 'folder', v_folder);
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
      'can_review', v_appr and d.status = 'submitted' and d.created_by is distinct from (select auth.uid()))
    order by d.folder, d.created_at desc)
    from app.dataset d
    left join app.profile pc on pc.user_id = d.created_by
    left join app.profile pr on pr.user_id = d.reviewed_by
    where v_all or d.status = 'published'), '[]'::jsonb);
end $function$;

-- Rename a dataset and/or move it to another folder. Names only; data and approval status are untouched.
create or replace function public.api_organize_dataset(p_id uuid, p_name text default null, p_folder text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_old record;
begin
  perform private.require_any(array['report_editor','data_steward','platform_admin']::app.role_name[]);
  select name, folder into v_old from app.dataset where id = p_id;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if p_name is not null and (btrim(p_name) = '' or length(p_name) > 120) then raise exception 'الاسم غير صالح'; end if;
  if p_folder is not null and (btrim(p_folder) = '' or length(p_folder) > 120) then raise exception 'اسم المجلد غير صالح'; end if;
  update app.dataset set name = coalesce(btrim(p_name), name), folder = coalesce(btrim(p_folder), folder) where id = p_id;
  perform private.log('dataset.organized', 'dataset', p_id::text, jsonb_build_object('from', jsonb_build_object('name', v_old.name, 'folder', v_old.folder), 'to', jsonb_build_object('name', p_name, 'folder', p_folder)));
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.api_rename_folder(p_old text, p_new text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_n int;
begin
  perform private.require_any(array['report_editor','data_steward','platform_admin']::app.role_name[]);
  if p_new is null or btrim(p_new) = '' or length(p_new) > 120 then raise exception 'اسم المجلد غير صالح'; end if;
  update app.dataset set folder = btrim(p_new) where coalesce(folder, 'عام') = p_old;
  get diagnostics v_n = row_count;
  perform private.log('dataset.folder_renamed', 'dataset', null, jsonb_build_object('from', p_old, 'to', p_new, 'datasets', v_n));
  return jsonb_build_object('ok', true, 'moved', v_n);
end $function$;

revoke all on function public.api_submit_dataset(text, text, text, text[], jsonb, boolean, text, text) from public, anon;
revoke all on function public.api_organize_dataset(uuid, text, text) from public, anon;
revoke all on function public.api_rename_folder(text, text) from public, anon;
grant execute on function public.api_submit_dataset(text, text, text, text[], jsonb, boolean, text, text) to authenticated;
grant execute on function public.api_organize_dataset(uuid, text, text) to authenticated;
grant execute on function public.api_rename_folder(text, text) to authenticated;
