-- DEC-01 (RULE-08): nothing is deleted any more.
--  * Datasets and dashboards are archived (hidden everywhere, restorable).
--  * Deleting rows or columns, or any other edit, creates a new dataset version; earlier versions stay and can be
--    re-activated. Undo = activate the previous version.
--  * A real delete is a dangerous operation: written reason, MFA re-verification (aal2), a second platform admin, audit.
--  * The synthetic-data purge touches only rows flagged is_synthetic = true (unchanged; covered by a test).
--
-- One central condition: the live tables become views (`app.dataset`, `app.dashboard`, `app.dataset_row`) over the
-- full tables (`*_all`). Every existing function keeps reading the same names and so excludes archived items and old
-- row versions without being rewritten.
-- down: supabase/migrations/down/20261207102000_archive_and_versions.down.sql

-- ---------- tables → *_all, live views keep the old names ----------
alter table app.dataset rename to dataset_all;
alter table app.dashboard rename to dashboard_all;
alter table app.dataset_row rename to dataset_row_all;

alter table app.dataset_all
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid,
  add column if not exists archive_reason text check (length(archive_reason) <= 500),
  add column if not exists version int not null default 1;
alter table app.dashboard_all
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid,
  add column if not exists archive_reason text check (length(archive_reason) <= 500),
  add column if not exists is_synthetic boolean not null default false;
alter table app.dataset_row_all
  add column if not exists version_from int not null default 1,
  add column if not exists version_to int;
alter table app.dataset_row_all drop constraint if exists dataset_row_pkey;
alter table app.dataset_row_all add constraint dataset_row_all_pkey primary key (dataset_id, row_no, version_from);
create unique index if not exists dataset_row_live on app.dataset_row_all(dataset_id, row_no) where version_to is null;
create index if not exists dataset_archived on app.dataset_all(archived_at) where archived_at is not null;

create view app.dataset with (security_barrier) as select * from app.dataset_all where archived_at is null;
create view app.dashboard with (security_barrier) as select * from app.dashboard_all where archived_at is null;
create view app.dataset_row with (security_barrier) as select * from app.dataset_row_all where version_to is null;
revoke all on app.dataset, app.dashboard, app.dataset_row from public, anon, authenticated;

-- ---------- versions ----------
create table app.dataset_version (
  dataset_id uuid not null references app.dataset_all(id) on delete cascade,
  version int not null,
  columns jsonb not null,
  row_count int not null,
  ops jsonb,
  restored_from int,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (dataset_id, version)
);
alter table app.dataset_version enable row level security;
revoke all on app.dataset_version from public, anon, authenticated;
insert into app.dataset_version(dataset_id, version, columns, row_count, created_by, created_at)
select d.id, d.version, d.columns, d.row_count, d.created_by, d.created_at from app.dataset_all d
on conflict do nothing;

create or replace function private.dataset_v1() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app.dataset_version(dataset_id, version, columns, row_count, created_by)
  values (new.id, new.version, new.columns, new.row_count, new.created_by) on conflict do nothing;
  return new;
end $$;
create trigger dataset_v1 after insert on app.dataset_all for each row execute function private.dataset_v1();
-- the first snapshot is taken after the rows are counted (submit inserts the dataset before its rows)
create or replace function private.dataset_v1_refresh() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.dataset_version v set columns = new.columns, row_count = new.row_count
  where v.dataset_id = new.id and v.version = new.version and v.ops is null and v.restored_from is null;
  return new;
end $$;
create trigger dataset_v1_refresh after update of columns, row_count on app.dataset_all for each row
  when (new.version = 1) execute function private.dataset_v1_refresh();

-- Writes one row of the next version: rows created in this version are updated in place, older ones are closed and copied.
create or replace function private.dsr_put(p_id uuid, p_row int, p_data jsonb, p_v int) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update app.dataset_row_all r set data = p_data
   where r.dataset_id = p_id and r.row_no = p_row and r.version_to is null and r.version_from = p_v;
  get diagnostics v_n = row_count;
  if v_n > 0 then return v_n; end if;
  update app.dataset_row_all r set version_to = p_v
   where r.dataset_id = p_id and r.row_no = p_row and r.version_to is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then return 0; end if;
  insert into app.dataset_row_all(dataset_id, row_no, data, version_from) values (p_id, p_row, p_data, p_v);
  return 1;
end $$;

-- Applies f(data) to every live row as part of version p_v (copy-on-write).
create or replace function private.dsr_map(p_id uuid, p_v int, p_patch jsonb, p_drop text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- rows already written in this version: change in place
  update app.dataset_row_all r set data = (case when p_drop is null then r.data else r.data - p_drop end) || coalesce(p_patch -> 'all', '{}'::jsonb)
                                      || coalesce(p_patch -> 'byrow' -> (r.row_no::text), '{}'::jsonb)
   where r.dataset_id = p_id and r.version_to is null and r.version_from = p_v;
  -- older rows: close first (the live-row index is unique), then copy forward with the change
  drop table if exists pg_temp.dsr_buf;
  create temp table dsr_buf on commit drop as
    select r.row_no, r.data from app.dataset_row_all r where r.dataset_id = p_id and r.version_to is null and r.version_from < p_v;
  update app.dataset_row_all r set version_to = p_v
   where r.dataset_id = p_id and r.version_to is null and r.version_from < p_v;
  insert into app.dataset_row_all(dataset_id, row_no, data, version_from)
  select p_id, b.row_no,
         (case when p_drop is null then b.data else b.data - p_drop end) || coalesce(p_patch -> 'all', '{}'::jsonb)
           || coalesce(p_patch -> 'byrow' -> (b.row_no::text), '{}'::jsonb),
         p_v
    from pg_temp.dsr_buf b;
  drop table pg_temp.dsr_buf;
end $$;

-- ---------- edit = new version ----------
create or replace function api.edit_dataset(p_id uuid, p_ops jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d record; op jsonb; k text; nm text; nm2 text; v_cols jsonb; v_names text[]; v_summary jsonb := '[]'::jsonb;
  v_pii text; v_vals jsonb; v_def jsonb; v_rows int; v_deleted int; v_v int; v_byrow jsonb;
begin
  perform private.require_any(array['report_editor','data_steward','platform_admin']::app.role_name[]);
  select * into d from app.dataset where id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) = 0 or jsonb_array_length(p_ops) > 50 then raise exception 'قائمة التعديلات غير صالحة'; end if;
  v_v := d.version + 1;

  for op in select value from jsonb_array_elements(p_ops) loop
    k := op ->> 'k';
    select columns into v_cols from app.dataset where id = p_id;
    select array_agg(c ->> 'name') into v_names from jsonb_array_elements(v_cols) c;

    if k = 'delete_rows' then
      if jsonb_typeof(op -> 'rows') <> 'array' then raise exception 'صفوف غير صالحة'; end if;
      update app.dataset_row_all r set version_to = v_v
       where r.dataset_id = p_id and r.version_to is null and r.version_from < v_v
         and r.row_no in (select (x #>> '{}')::int from jsonb_array_elements(op -> 'rows') x);
      get diagnostics v_deleted = row_count;
      delete from app.dataset_row_all r  -- rows created earlier in this same version were never visible
       where r.dataset_id = p_id and r.version_from = v_v and r.row_no in (select (x #>> '{}')::int from jsonb_array_elements(op -> 'rows') x);
      if not exists (select 1 from app.dataset_row r where r.dataset_id = p_id) then raise exception 'لا يمكن حذف كل الصفوف؛ أرشفي مجموعة البيانات بدلاً من ذلك'; end if;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'count', v_deleted));

    elsif k = 'delete_column' then
      nm := op ->> 'col';
      if not nm = any(v_names) then raise exception 'العمود «%» غير موجود', nm; end if;
      if cardinality(v_names) <= 1 then raise exception 'لا يمكن حذف العمود الوحيد'; end if;
      perform private.dsr_map(p_id, v_v, '{}'::jsonb, nm);
      update app.dataset set columns = (select jsonb_agg(c order by o) from jsonb_array_elements(v_cols) with ordinality t(c, o) where c ->> 'name' <> nm) where id = p_id;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm));

    elsif k = 'rename_column' then
      nm := op ->> 'col'; nm2 := btrim(coalesce(op ->> 'to', ''));
      if not nm = any(v_names) then raise exception 'العمود «%» غير موجود', nm; end if;
      if nm2 = '' or length(nm2) > 60 then raise exception 'اسم العمود غير صالح'; end if;
      if nm2 = any(v_names) and nm2 <> nm then raise exception 'يوجد عمود بالاسم «%»', nm2; end if;
      if private.pii_header(nm2) then raise exception 'اسم العمود يوحي ببيانات شخصية: %', nm2; end if;
      select jsonb_build_object('byrow', coalesce(jsonb_object_agg(r.row_no::text, jsonb_build_object(nm2, r.data -> nm)), '{}'::jsonb))
        into v_byrow from app.dataset_row r where r.dataset_id = p_id;
      perform private.dsr_map(p_id, v_v, v_byrow, nm);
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
      select jsonb_build_object('byrow', coalesce(jsonb_object_agg(r.row_no::text, jsonb_build_object(nm, coalesce(v_vals -> (r.row_no::text), v_def))), '{}'::jsonb))
        into v_byrow from app.dataset_row r where r.dataset_id = p_id;
      perform private.dsr_map(p_id, v_v, v_byrow, null);
      update app.dataset set columns = v_cols || jsonb_build_array(jsonb_build_object('name', nm, 'added', true)) where id = p_id;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm, 'formula', op -> 'formula'));

    elsif k = 'set_cell' then
      nm := op ->> 'col';
      if not nm = any(v_names) then raise exception 'العمود «%» غير موجود', nm; end if;
      if jsonb_typeof(coalesce(op -> 'value', 'null'::jsonb)) not in ('string', 'number', 'null') then raise exception 'قيمة غير صالحة'; end if;
      if jsonb_typeof(op -> 'value') in ('string', 'number') and private.pii_value(op ->> 'value') is not null then raise exception 'القيمة تحتوي بيانات شخصية'; end if;
      select private.dsr_put(p_id, (op ->> 'row')::int, r.data || jsonb_build_object(nm, op -> 'value'), v_v) into v_rows
        from app.dataset_row r where r.dataset_id = p_id and r.row_no = (op ->> 'row')::int;
      if coalesce(v_rows, 0) = 0 then raise exception 'الصف غير موجود'; end if;
      v_summary := v_summary || jsonb_build_array(jsonb_build_object('k', k, 'col', nm, 'row', op -> 'row'));

    else
      raise exception 'تعديل غير معروف: %', k;
    end if;
  end loop;

  v_cols := private.dataset_recompute(p_id);
  update app.dataset set version = v_v, viz = null, edited_at = now(), edited_by = (select auth.uid()),
    modified_after_approval = (status = 'published') or modified_after_approval
  where id = p_id;
  insert into app.dataset_version(dataset_id, version, columns, row_count, ops, created_by)
  select p_id, v_v, d2.columns, d2.row_count, v_summary, (select auth.uid()) from app.dataset d2 where d2.id = p_id;
  delete from app.ai_insight;  -- cached chart readings may now be wrong (a cache, not data)
  perform private.log('dataset.edited', 'dataset', p_id::text, jsonb_build_object('ops', v_summary, 'was_published', d.status = 'published', 'version', v_v));
  return jsonb_build_object('ok', true, 'columns', v_cols, 'rows', (select row_count from app.dataset where id = p_id), 'flagged', d.status = 'published', 'version', v_v);
end $$;

-- Re-activates an earlier version by creating a new one with exactly its rows and columns (history stays intact).
create or replace function api.restore_dataset_version(p_id uuid, p_version int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d record; v record; v_v int;
begin
  perform private.require_any(array['report_editor','data_steward','platform_admin']::app.role_name[]);
  select * into d from app.dataset where id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  select * into v from app.dataset_version where dataset_id = p_id and version = p_version;
  if not found then raise exception 'الإصدار غير موجود'; end if;
  if p_version = d.version then return jsonb_build_object('ok', true, 'version', d.version); end if;
  v_v := d.version + 1;
  update app.dataset_row_all r set version_to = v_v where r.dataset_id = p_id and r.version_to is null;
  insert into app.dataset_row_all(dataset_id, row_no, data, version_from)
  select r.dataset_id, r.row_no, r.data, v_v from app.dataset_row_all r
   where r.dataset_id = p_id and r.version_from <= p_version and (r.version_to is null or r.version_to > p_version)
     and r.version_from <> v_v;
  update app.dataset set columns = v.columns, version = v_v, viz = null, edited_at = now(), edited_by = (select auth.uid()),
    modified_after_approval = (status = 'published') or modified_after_approval where id = p_id;
  perform private.dataset_recompute(p_id);
  insert into app.dataset_version(dataset_id, version, columns, row_count, ops, restored_from, created_by)
  select p_id, v_v, d2.columns, d2.row_count, jsonb_build_array(jsonb_build_object('k', 'restore', 'from', p_version)), p_version, (select auth.uid())
    from app.dataset d2 where d2.id = p_id;
  delete from app.ai_insight;
  perform private.log('dataset.version_restored', 'dataset', p_id::text, jsonb_build_object('from', p_version, 'version', v_v));
  return jsonb_build_object('ok', true, 'version', v_v);
end $$;

create or replace function api.dataset_versions(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_dataset(p_id) then raise exception 'ليست لديك صلاحية لهذه البيانات' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('version', v.version, 'rows', v.row_count, 'columns', jsonb_array_length(v.columns),
      'ops', v.ops, 'restored_from', v.restored_from, 'at', v.created_at, 'by', coalesce(p.email, 'النظام'),
      'current', v.version = d.version) order by v.version desc)
    from app.dataset_version v join app.dataset d on d.id = v.dataset_id left join app.profile p on p.user_id = v.created_by
    where v.dataset_id = p_id), '[]'::jsonb);
end $$;

-- ---------- archive instead of delete ----------
create or replace function api.archive_dataset(p_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from app.dataset x where x.id = p_id;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if not (private.has_any_role(array['platform_admin']::app.role_name[])
          or (d.created_by = (select auth.uid()) and d.status <> 'published' and private.has_any_role(array['report_editor','data_steward']::app.role_name[]))) then
    raise exception 'ليست لديك صلاحية لأرشفة هذه البيانات' using errcode = '42501';
  end if;
  update app.dataset_all set archived_at = now(), archived_by = (select auth.uid()), archive_reason = left(p_reason, 500) where id = p_id;
  perform private.log('dataset.archived', 'dataset', p_id::text, jsonb_build_object('name', d.name, 'reason', left(p_reason, 500)));
  return jsonb_build_object('ok', true);
end $$;

-- kept for the existing UI: "delete" now archives
create or replace function api.delete_dataset(p_id uuid) returns void
language sql security definer set search_path = '' as $$ select api.archive_dataset(p_id, null); $$;

create or replace function api.restore_dataset(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from app.dataset_all x where x.id = p_id and x.archived_at is not null;
  if not found then raise exception 'لا توجد مجموعة بيانات مؤرشفة بهذا المعرّف'; end if;
  if not (private.has_any_role(array['platform_admin']::app.role_name[])
          or (d.created_by = (select auth.uid()) and private.has_any_role(array['report_editor','data_steward']::app.role_name[]))) then
    raise exception 'ليست لديك صلاحية لاسترجاع هذه البيانات' using errcode = '42501';
  end if;
  update app.dataset_all set archived_at = null, archived_by = null, archive_reason = null where id = p_id;
  perform private.log('dataset.restored', 'dataset', p_id::text, jsonb_build_object('name', d.name));
  return jsonb_build_object('ok', true);
end $$;

create or replace function api.delete_dashboard(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from app.dashboard x where x.id = p_id;
  if not found then raise exception 'اللوحة غير موجودة'; end if;
  if not (private.has_any_role(array['platform_admin']::app.role_name[])
          or (d.published_layout is null and d.created_by = (select auth.uid()))) then
    raise exception 'ليست لديك صلاحية أرشفة هذه اللوحة' using errcode = '42501';
  end if;
  update app.dashboard_all set archived_at = now(), archived_by = (select auth.uid()), is_home = false where id = p_id;
  perform private.log('dashboard.archived', 'dashboard', p_id::text, jsonb_build_object('title', d.title));
end $$;

create or replace function api.restore_dashboard(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from app.dashboard_all x where x.id = p_id and x.archived_at is not null;
  if not found then raise exception 'لا توجد لوحة مؤرشفة بهذا المعرّف'; end if;
  if not (private.has_any_role(array['platform_admin']::app.role_name[]) or d.created_by = (select auth.uid())) then
    raise exception 'ليست لديك صلاحية لاسترجاع هذه اللوحة' using errcode = '42501';
  end if;
  update app.dashboard_all set archived_at = null, archived_by = null, archive_reason = null where id = p_id;
  perform private.log('dashboard.restored', 'dashboard', p_id::text, jsonb_build_object('title', d.title));
  return jsonb_build_object('ok', true);
end $$;

create or replace function api.archive() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  return jsonb_build_object(
    'datasets', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'folder', d.folder, 'rows', d.row_count,
        'archived_at', d.archived_at, 'archived_by', p.email, 'reason', d.archive_reason,
        'can_restore', private.has_any_role(array['platform_admin']::app.role_name[]) or d.created_by = (select auth.uid())) order by d.archived_at desc)
      from app.dataset_all d left join app.profile p on p.user_id = d.archived_by where d.archived_at is not null), '[]'::jsonb),
    'dashboards', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'archived_at', b.archived_at, 'archived_by', p.email,
        'can_restore', private.has_any_role(array['platform_admin']::app.role_name[]) or b.created_by = (select auth.uid())) order by b.archived_at desc)
      from app.dashboard_all b left join app.profile p on p.user_id = b.archived_by where b.archived_at is not null), '[]'::jsonb));
end $$;

-- ---------- real deletion: dangerous, two people, MFA ----------
create table app.hard_delete_request (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('dataset', 'dashboard')),
  entity_id uuid not null,
  reason text not null check (length(btrim(reason)) between 10 and 1000),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  approved_by uuid,
  executed_at timestamptz,
  constraint hard_delete_two_people check (approved_by is null or approved_by <> requested_by)
);
alter table app.hard_delete_request enable row level security;
revoke all on app.hard_delete_request from public, anon, authenticated;

create or replace function private.require_mfa() returns void language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'هذه عملية خطرة: أعيدي التحقق بالعامل الثاني ثم حاولي مجدداً' using errcode = '42501';
  end if;
end $$;

create or replace function api.request_hard_delete(p_entity text, p_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  perform private.require_mfa();
  if p_entity not in ('dataset', 'dashboard') then raise exception 'نوع غير صالح'; end if;
  if coalesce(length(btrim(p_reason)), 0) < 10 then raise exception 'اكتبي سبب الحذف الفعلي (10 أحرف على الأقل)'; end if;
  if p_entity = 'dataset' and not exists (select 1 from app.dataset_all where id = p_id and archived_at is not null) then raise exception 'أرشفي العنصر أولاً'; end if;
  if p_entity = 'dashboard' and not exists (select 1 from app.dashboard_all where id = p_id and archived_at is not null) then raise exception 'أرشفي العنصر أولاً'; end if;
  insert into app.hard_delete_request(entity, entity_id, reason, requested_by) values (p_entity, p_id, btrim(p_reason), (select auth.uid())) returning id into v;
  perform private.log('hard_delete.requested', p_entity, p_id::text, jsonb_build_object('request', v, 'reason', btrim(p_reason)));
  return v;
end $$;

create or replace function api.approve_hard_delete(p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  perform private.require_mfa();
  select * into r from app.hard_delete_request where id = p_request for update;
  if not found or r.executed_at is not null then raise exception 'الطلب غير موجود أو نُفّذ'; end if;
  if r.requested_by = (select auth.uid()) then raise exception 'يوافق على الحذف الفعلي مسؤول آخر غير مقدّم الطلب' using errcode = '42501'; end if;
  update app.hard_delete_request set approved_by = (select auth.uid()), executed_at = now() where id = p_request;
  if r.entity = 'dataset' then delete from app.dataset_all where id = r.entity_id and archived_at is not null;
  else delete from app.dashboard_all where id = r.entity_id and archived_at is not null; end if;
  perform private.log('hard_delete.executed', r.entity, r.entity_id::text, jsonb_build_object('request', p_request, 'requested_by', r.requested_by, 'reason', r.reason));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function private.dataset_v1(), private.dataset_v1_refresh(), private.dsr_put(uuid, int, jsonb, int),
  private.dsr_map(uuid, int, jsonb, text), private.require_mfa() from public, anon, authenticated;
revoke all on function api.restore_dataset_version(uuid, int), api.dataset_versions(uuid), api.archive_dataset(uuid, text),
  api.restore_dataset(uuid), api.restore_dashboard(uuid), api.archive(), api.request_hard_delete(text, uuid, text),
  api.approve_hard_delete(uuid) from public, anon;
grant execute on function api.restore_dataset_version(uuid, int), api.dataset_versions(uuid), api.archive_dataset(uuid, text),
  api.restore_dataset(uuid), api.restore_dashboard(uuid), api.archive(), api.request_hard_delete(text, uuid, text),
  api.approve_hard_delete(uuid) to authenticated, service_role;

-- transitional public wrappers for the new functions (same pattern as 20261207101000)
do $$
declare f record; v_call text;
begin
  for f in select p.proname, pg_get_function_arguments(p.oid) args, pg_get_function_identity_arguments(p.oid) ident,
                  pg_get_function_result(p.oid) ret, p.proargnames names
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' and not exists (select 1 from pg_proc q join pg_namespace m on m.oid = q.pronamespace
                                                   where m.nspname = 'public' and q.proname = 'api_' || p.proname) loop
    select coalesce(string_agg(format('%1$I => %1$I', x), ', '), '') into v_call from unnest(f.names) x;
    execute format('create function public.%I(%s) returns %s language sql security invoker set search_path = '''' as $w$ select api.%I(%s) $w$',
      'api_' || f.proname, f.args, f.ret, f.proname, v_call);
    execute format('comment on function public.%I(%s) is %L', 'api_' || f.proname, f.ident,
      'DEPRECATED: transitional wrapper for api.' || f.proname || ' (ADR-0002). Removed in phase H.');
    execute format('revoke all on function public.%I(%s) from public, anon', 'api_' || f.proname, f.ident);
    execute format('grant execute on function public.%I(%s) to authenticated, service_role', 'api_' || f.proname, f.ident);
  end loop;
end $$;
