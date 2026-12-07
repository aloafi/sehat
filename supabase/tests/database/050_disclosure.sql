-- DEC-02: default protection and the two-person rule for 'operational'.
begin;
\ir 000_fixtures.sql.inc
select plan(5);
create or replace function pg_temp.as_user(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true), set_config('role', 'authenticated', true);
$$;
select is((select count(*)::int from app.dataset_all where disclosure_class <> 'person'), 0, 'كل المجموعات «person» افتراضياً');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select is(public.api_propose_disclosure_class('00000000-0000-0000-0000-0000000000d2', 'operational', 'مؤشرات تشغيلية بلا أشخاص') ->> 'pending_approval', 'true', 'الاقتراح ينتظر اعتماداً');
select set_config('role', 'postgres', true);
select is((select disclosure_class from app.dataset where id = '00000000-0000-0000-0000-0000000000d2'), 'person', 'لا يتغير التصنيف بالاقتراح وحده');
-- the proposer cannot approve their own proposal even with the approver role
insert into app.user_role(user_id, role) values ('00000000-0000-0000-0000-0000000000a3', 'approver');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.api_approve_disclosure_class('00000000-0000-0000-0000-0000000000d2')$$, '42501', null, 'المقترح لا يعتمد اقتراحه');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select is(public.api_approve_disclosure_class('00000000-0000-0000-0000-0000000000d2') ->> 'class', 'operational', 'معتمِد آخر يعتمد التحويل');
select * from finish();
rollback;
