-- Shared fixtures for the pgTAP suites (included by each test file; everything is rolled back at the end).
-- One active user per role, one pending user with no role, and a few objects to act on.
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

insert into app.setting(key, value) values ('admin_email', 'nobody@invalid.test')
  on conflict (key) do update set value = excluded.value;

insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'exec@t.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'editor@t.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'steward@t.test'),
  ('00000000-0000-0000-0000-0000000000a4', 'approver@t.test'),
  ('00000000-0000-0000-0000-0000000000a5', 'admin@t.test'),
  ('00000000-0000-0000-0000-0000000000a6', 'auditor@t.test'),
  ('00000000-0000-0000-0000-0000000000a7', 'pending@t.test');

update app.profile set status = 'active', activated_at = now() where user_id::text like '00000000-0000-0000-0000-0000000000a%' and user_id <> '00000000-0000-0000-0000-0000000000a7';
insert into app.user_role(user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'executive_viewer'),
  ('00000000-0000-0000-0000-0000000000a2', 'report_editor'),
  ('00000000-0000-0000-0000-0000000000a3', 'data_steward'),
  ('00000000-0000-0000-0000-0000000000a4', 'approver'),
  ('00000000-0000-0000-0000-0000000000a5', 'platform_admin'),
  ('00000000-0000-0000-0000-0000000000a6', 'auditor');

-- a submitted dataset uploaded by the editor, a published one, a draft dashboard by the editor, a submitted KPI batch
insert into app.dataset(id, name, created_by, status, columns, row_count, attested_aggregate, folder)
values ('00000000-0000-0000-0000-0000000000d1', 'fixture submitted', '00000000-0000-0000-0000-0000000000a2', 'submitted',
        '[{"name":"x","type":"number"}]', 1, true, 'fx'),
       ('00000000-0000-0000-0000-0000000000d2', 'fixture published', '00000000-0000-0000-0000-0000000000a2', 'published',
        '[{"name":"x","type":"number"}]', 1, true, 'fx');
insert into app.dataset_row(dataset_id, row_no, data) values
  ('00000000-0000-0000-0000-0000000000d1', 1, '{"x":1}'), ('00000000-0000-0000-0000-0000000000d2', 1, '{"x":1}');
insert into app.dashboard(id, title, created_by, updated_by) values
  ('00000000-0000-0000-0000-0000000000b1', 'fixture board', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2');
-- archived items (archive tables exist from migration 20261207102000)
insert into app.dataset_all(id, name, created_by, status, columns, row_count, attested_aggregate, folder, archived_at)
values ('00000000-0000-0000-0000-0000000000d4', 'fixture archived', '00000000-0000-0000-0000-0000000000a2', 'submitted',
        '[{"name":"x","type":"number"}]', 1, true, 'fx', now());
insert into app.dashboard_all(id, title, created_by, updated_by, archived_at) values
  ('00000000-0000-0000-0000-0000000000b2', 'archived board', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2', now());
insert into app.upload_batch(id, file_name, created_by, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'fixture.xlsx', '00000000-0000-0000-0000-0000000000a2', 'submitted');

-- Runs one statement as a given user (null = anonymous) and reports 'ok' or 'denied'. The statement's effects are always
-- rolled back so that one call cannot change the outcome of the next.
create or replace function pg_temp.try_as(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v_state text; v_msg text;
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
  perform set_config('role', case when p_uid is null then 'anon' else 'authenticated' end, true);
  begin
    execute p_sql;
    raise exception using errcode = 'P0099', message = 'sehat-test-rollback';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
  end;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  if v_state = 'P0099' then return 'ok'; end if;
  if v_state in ('42501', '28000') or v_msg ~ '(صلاحية|تسجيل الدخول|النشر للمعتمِد)' then return 'denied'; end if;
  return 'ok';  -- reached the function body and failed for another reason (validation, not found …): access was allowed
end $$;
