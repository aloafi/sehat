-- DEC-02 (RULE-04): every dataset carries a disclosure class. Default is protection: 'person'.
-- The automatic check only suggests; moving to 'operational' needs a data steward's (or admin's) proposal and a
-- second person's approval, both audited. Enforcement of k=10 / complementary suppression for 'person' datasets is
-- applied inside api.* in a later phase; nothing is reclassified by this migration.
-- down: supabase/migrations/down/20261207103000_disclosure_class.down.sql

alter table app.dataset_all
  add column if not exists disclosure_class text not null default 'person' check (disclosure_class in ('person', 'operational')),
  add column if not exists disclosure_proposed text check (disclosure_proposed in ('person', 'operational')),
  add column if not exists disclosure_reason text check (length(disclosure_reason) <= 500),
  add column if not exists disclosure_proposed_by uuid,
  add column if not exists disclosure_proposed_at timestamptz;

-- the live view must expose the new columns
create or replace view app.dataset with (security_barrier) as select * from app.dataset_all where archived_at is null;
revoke all on app.dataset from public, anon, authenticated;

create or replace function api.propose_disclosure_class(p_id uuid, p_class text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  perform private.require_any(array['data_steward', 'platform_admin']::app.role_name[]);
  if p_class not in ('person', 'operational') then raise exception 'تصنيف غير صالح'; end if;
  if coalesce(length(btrim(p_reason)), 0) < 5 then raise exception 'اكتبي سبب التصنيف'; end if;
  select * into d from app.dataset where id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if p_class = 'person' then  -- moving to the protective class needs no second person
    update app.dataset set disclosure_class = 'person', disclosure_proposed = null, disclosure_proposed_by = null, disclosure_proposed_at = null,
      disclosure_reason = left(btrim(p_reason), 500) where id = p_id;
  else
    update app.dataset set disclosure_proposed = p_class, disclosure_reason = left(btrim(p_reason), 500),
      disclosure_proposed_by = (select auth.uid()), disclosure_proposed_at = now() where id = p_id;
  end if;
  perform private.log('dataset.disclosure_proposed', 'dataset', p_id::text, jsonb_build_object('from', d.disclosure_class, 'to', p_class, 'reason', left(btrim(p_reason), 500)));
  return jsonb_build_object('ok', true, 'pending_approval', p_class = 'operational');
end $$;

create or replace function api.approve_disclosure_class(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  select * into d from app.dataset where id = p_id for update;
  if not found or d.disclosure_proposed is null then raise exception 'لا يوجد تصنيف بانتظار الاعتماد'; end if;
  if d.disclosure_proposed_by = (select auth.uid()) then raise exception 'يعتمد التصنيف شخص غير الذي اقترحه' using errcode = '42501'; end if;
  update app.dataset set disclosure_class = d.disclosure_proposed, disclosure_proposed = null where id = p_id;
  perform private.log('dataset.disclosure_approved', 'dataset', p_id::text,
    jsonb_build_object('from', d.disclosure_class, 'to', d.disclosure_proposed, 'proposed_by', d.disclosure_proposed_by, 'reason', d.disclosure_reason));
  return jsonb_build_object('ok', true, 'class', d.disclosure_proposed);
end $$;

revoke all on function api.propose_disclosure_class(uuid, text, text), api.approve_disclosure_class(uuid) from public, anon;
grant execute on function api.propose_disclosure_class(uuid, text, text), api.approve_disclosure_class(uuid) to authenticated, service_role;

create function public.api_propose_disclosure_class(p_id uuid, p_class text, p_reason text) returns jsonb
language sql security invoker set search_path = '' as $w$ select api.propose_disclosure_class(p_id => p_id, p_class => p_class, p_reason => p_reason) $w$;
create function public.api_approve_disclosure_class(p_id uuid) returns jsonb
language sql security invoker set search_path = '' as $w$ select api.approve_disclosure_class(p_id => p_id) $w$;
comment on function public.api_propose_disclosure_class(uuid, text, text) is 'DEPRECATED: transitional wrapper for api.propose_disclosure_class (ADR-0002). Removed in phase H.';
comment on function public.api_approve_disclosure_class(uuid) is 'DEPRECATED: transitional wrapper for api.approve_disclosure_class (ADR-0002). Removed in phase H.';
revoke all on function public.api_propose_disclosure_class(uuid, text, text), public.api_approve_disclosure_class(uuid) from public, anon;
grant execute on function public.api_propose_disclosure_class(uuid, text, text), public.api_approve_disclosure_class(uuid) to authenticated, service_role;
