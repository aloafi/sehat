-- DEC-01: archive/restore, versions instead of deletes, the dangerous real delete, and the synthetic purge boundary.
begin;
\ir 000_fixtures.sql.inc
select plan(14);

create or replace function pg_temp.as_user(p_uid uuid, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true),
         set_config('role', 'authenticated', true);
$$;
create or replace function pg_temp.as_owner() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;
create or replace function pg_temp.snapshot(p uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'ds', (select to_jsonb(d) - 'archived_at' - 'archived_by' - 'archive_reason' from app.dataset_all d where d.id = p),
    'rows', (select jsonb_agg(r.data order by r.row_no) from app.dataset_row r where r.dataset_id = p));
$$;

-- a dataset with three rows, owned by the editor
insert into app.dataset(id, name, created_by, status, columns, row_count, attested_aggregate)
values ('00000000-0000-0000-0000-0000000000d5', 'versioned', '00000000-0000-0000-0000-0000000000a2', 'submitted', '[{"name":"x","type":"number"},{"name":"y","type":"number"}]', 3, true);
insert into app.dataset_row(dataset_id, row_no, data) values
  ('00000000-0000-0000-0000-0000000000d5', 1, '{"x":1,"y":10}'), ('00000000-0000-0000-0000-0000000000d5', 2, '{"x":2,"y":20}'), ('00000000-0000-0000-0000-0000000000d5', 3, '{"x":3,"y":30}');
create temp table before as select pg_temp.snapshot('00000000-0000-0000-0000-0000000000d5') s;

-- 1. archive → hidden; restore → exactly as before
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.api_delete_dataset('00000000-0000-0000-0000-0000000000d5')$$, '«حذف» مجموعة بيانات يؤرشفها');
select ok(not exists (select 1 from jsonb_array_elements(public.api_datasets()) e where e ->> 'id' = '00000000-0000-0000-0000-0000000000d5'),
  'المؤرشفة لا تظهر في القوائم');
select throws_ok($$select public.api_dataset('00000000-0000-0000-0000-0000000000d5', 10)$$, '42501', null, 'المؤرشفة لا تُقرأ');
select lives_ok($$select public.api_restore_dataset('00000000-0000-0000-0000-0000000000d5')$$, 'الاسترجاع ينجح');
select pg_temp.as_owner();
select is(pg_temp.snapshot('00000000-0000-0000-0000-0000000000d5'), (select s from before), 'الأرشفة ثم الاسترجاع تعيد الحالة كما كانت');

-- 2. deleting a row creates version 2; version 1 stays intact and can be re-activated
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select is((public.api_edit_dataset('00000000-0000-0000-0000-0000000000d5', '[{"k":"delete_rows","rows":[2]},{"k":"delete_column","col":"y"}]') ->> 'version')::int, 2,
  'حذف صف وعمود ينتج الإصدار 2');
select pg_temp.as_owner();
select is((select row_count from app.dataset where id = '00000000-0000-0000-0000-0000000000d5'), 2, 'الإصدار الحالي بصفين');
select is((select count(*)::int from app.dataset_row_all where dataset_id = '00000000-0000-0000-0000-0000000000d5' and version_from = 1), 3,
  'صفوف الإصدار 1 الثلاثة ما زالت محفوظة كما هي');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.api_restore_dataset_version('00000000-0000-0000-0000-0000000000d5', 1)$$, 'التراجع = تفعيل الإصدار 1');
select pg_temp.as_owner();
select is(pg_temp.snapshot('00000000-0000-0000-0000-0000000000d5') -> 'rows', (select s -> 'rows' from before), 'بيانات الإصدار 1 عادت كاملة');

-- 3. real delete: MFA + a second admin
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a9', 'admin2@t.test');
update app.profile set status = 'active' where user_id = '00000000-0000-0000-0000-0000000000a9';
insert into app.user_role(user_id, role) values ('00000000-0000-0000-0000-0000000000a9', 'platform_admin');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5', 'aal2');
create temp table req as select public.api_request_hard_delete('dataset', '00000000-0000-0000-0000-0000000000d4', 'بيانات اختبار مكررة لا حاجة لها') id;
select throws_ok($$select public.api_approve_hard_delete((select id from req))$$, '42501', null, 'مقدّم الطلب لا يوافق على حذفه');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a9', 'aal1');
select throws_ok($$select public.api_approve_hard_delete((select id from req))$$, '42501', null, 'الموافقة بلا عامل ثانٍ مرفوضة');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a9', 'aal2');
select lives_ok($$select public.api_approve_hard_delete((select id from req))$$, 'مسؤول ثانٍ بعامل ثانٍ ينفّذ الحذف الفعلي');

-- 4. the synthetic purge never touches unflagged data
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select public.api_delete_synthetic('حذف');
select pg_temp.as_owner();
select is((select count(*)::int from app.dataset_all where id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d5')), 3,
  'حذف البيانات الاصطناعية لا يمس غير الموسوم');

select * from finish();
rollback;
