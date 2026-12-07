
-- Owner's choice: the person who uploads may also approve. Kept as a setting (allow_self_approval) and every
-- self-approval is recorded in the audit log with self_approved = true.
insert into app.setting(key, value) values ('allow_self_approval', 'true') on conflict (key) do update set value = 'true';

create or replace function private.self_approval_ok() returns boolean language sql stable security definer set search_path to '' as
$$ select coalesce((select value = 'true' from app.setting where key = 'allow_self_approval'), false) $$;
revoke all on function private.self_approval_ok() from public, anon, authenticated;

create or replace function public.api_review_dataset(p_id uuid, p_decision text, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare d record; v_self boolean;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  if p_decision not in ('approve','reject') then raise exception 'قرار غير صالح'; end if;
  select * into d from app.dataset x where x.id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if d.status <> 'submitted' then raise exception 'ليست بانتظار الاعتماد'; end if;
  v_self := d.created_by = (select auth.uid());
  if v_self and not private.self_approval_ok() then raise exception 'لا يمكن اعتماد بيانات رفعتِها بنفسك (مبدأ فصل المهام)'; end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then raise exception 'سبب الرفض مطلوب'; end if;
  update app.dataset x set status = case when p_decision = 'approve' then 'published'::app.batch_status else 'rejected'::app.batch_status end,
    reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(p_note, 1000)
  where x.id = p_id;
  perform private.log(case when p_decision = 'approve' then 'dataset.published' else 'dataset.rejected' end, 'dataset', p_id::text,
                      jsonb_build_object('name', d.name, 'note', left(p_note, 1000), 'self_approved', v_self));
  return jsonb_build_object('status', case when p_decision = 'approve' then 'published' else 'rejected' end);
end $function$;

-- Approve or reject many at once (e.g. a whole folder). Same checks per dataset.
create or replace function public.api_review_datasets(p_ids uuid[], p_decision text, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid; v_ok int := 0; v_skip int := 0;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  if cardinality(p_ids) > 500 then raise exception 'الحد 500 في المرة'; end if;
  foreach v_id in array p_ids loop
    if exists (select 1 from app.dataset where id = v_id and status = 'submitted'
               and (created_by is distinct from (select auth.uid()) or private.self_approval_ok())) then
      perform public.api_review_dataset(v_id, p_decision, p_note);
      v_ok := v_ok + 1;
    else v_skip := v_skip + 1; end if;
  end loop;
  return jsonb_build_object('done', v_ok, 'skipped', v_skip);
end $function$;
revoke all on function public.api_review_datasets(uuid[], text, text) from public, anon;
grant execute on function public.api_review_datasets(uuid[], text, text) to authenticated;

create or replace function public.api_review_batch(p_batch uuid, p_decision text, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare b record; v_superseded int := 0; v_published int := 0; v_self boolean;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  if p_decision not in ('approve','reject') then raise exception 'قرار غير صالح'; end if;
  select * into b from app.upload_batch x where x.id = p_batch for update;
  if not found then raise exception 'الدفعة غير موجودة'; end if;
  if b.status <> 'submitted' then raise exception 'الدفعة ليست بانتظار الاعتماد'; end if;
  v_self := b.created_by = (select auth.uid());
  if v_self and not private.self_approval_ok() then raise exception 'لا يمكن اعتماد دفعة رفعتِها بنفسك (مبدأ فصل المهام)'; end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then raise exception 'سبب الرفض مطلوب'; end if;
  if p_decision = 'reject' then
    update app.upload_batch x set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(p_note, 1000) where x.id = p_batch;
    perform private.log('batch.rejected', 'upload_batch', p_batch::text, jsonb_build_object('note', left(p_note, 1000), 'self_approved', v_self));
    return jsonb_build_object('status', 'rejected');
  end if;
  update app.fact_kpi f set is_published = false
  from app.staged_row s, app.kpi_definition k, app.org_unit o
  where s.batch_id = p_batch and k.code = s.kpi_code and o.code = s.org_code
    and f.kpi_id = k.id and f.org_unit_id = o.id and f.period = s.period and f.is_published;
  get diagnostics v_superseded = row_count;
  insert into app.fact_kpi(kpi_id, org_unit_id, period, numerator, denominator, value, batch_id, is_published, is_synthetic)
  select k.id, o.id, s.period, s.numerator, s.denominator,
         case when k.additivity = 'ratio' then s.numerator / s.denominator * k.scale else s.value end,
         p_batch, true, b.is_synthetic
  from app.staged_row s
  join app.kpi_definition k on k.code = s.kpi_code
  join app.org_unit o on o.code = s.org_code and o.is_current
  where s.batch_id = p_batch;
  get diagnostics v_published = row_count;
  update app.upload_batch x set status = 'published', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(p_note, 1000) where x.id = p_batch;
  perform private.log('batch.published', 'upload_batch', p_batch::text,
                      jsonb_build_object('published', v_published, 'superseded', v_superseded, 'note', left(p_note, 1000), 'self_approved', v_self));
  return jsonb_build_object('status', 'published', 'published', v_published, 'superseded', v_superseded);
end $function$;

create or replace function public.api_accept_dataset_edit(p_id uuid)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare d record;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  select * into d from app.dataset where id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if not d.modified_after_approval then return jsonb_build_object('ok', true); end if;
  if d.edited_by = (select auth.uid()) and not private.self_approval_ok() then raise exception 'يعتمد التعديل معتمِد غير الذي عدّل البيانات' using errcode = '42501'; end if;
  update app.dataset set modified_after_approval = false, reviewed_by = (select auth.uid()), reviewed_at = now() where id = p_id;
  perform private.log('dataset.edit_accepted', 'dataset', p_id::text, jsonb_build_object('name', d.name, 'self_approved', d.edited_by = (select auth.uid())));
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.api_datasets()
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_all boolean; v_appr boolean; v_self boolean := private.self_approval_ok();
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
      'can_accept_edit', v_appr and d.modified_after_approval and (v_self or d.edited_by is distinct from (select auth.uid())),
      'can_delete', private.has_any_role(array['platform_admin']::app.role_name[]) or (d.created_by = (select auth.uid()) and d.status <> 'published'),
      'can_review', v_appr and d.status = 'submitted' and (v_self or d.created_by is distinct from (select auth.uid())))
    order by d.folder, d.created_at desc)
    from app.dataset d
    left join app.profile pc on pc.user_id = d.created_by
    left join app.profile pr on pr.user_id = d.reviewed_by
    left join app.profile pe on pe.user_id = d.edited_by
    where v_all or d.status = 'published'), '[]'::jsonb);
end $function$;

create or replace function public.api_batches()
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_is_approver boolean; v_self boolean := private.self_approval_ok();
begin
  perform private.require_any(array['report_editor','data_steward','approver','platform_admin','auditor']::app.role_name[]);
  v_is_approver := private.has_any_role(array['approver']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'file', b.file_name, 'status', b.status, 'rows', b.row_count, 'errors', b.error_count,
      'created_at', b.created_at, 'created_by', coalesce(pc.email, 'النظام'),
      'reviewed_by', pr.email, 'reviewed_at', b.reviewed_at, 'note', b.review_note,
      'synthetic', b.is_synthetic, 'pii', b.pii_server, 'error_list', b.errors,
      'mine', b.created_by = (select auth.uid()),
      'can_review', v_is_approver and b.status = 'submitted' and (v_self or b.created_by is distinct from (select auth.uid())))
    order by b.created_at desc)
    from app.upload_batch b
    left join app.profile pc on pc.user_id = b.created_by
    left join app.profile pr on pr.user_id = b.reviewed_by), '[]'::jsonb);
end $function$;
