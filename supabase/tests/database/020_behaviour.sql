-- Behaviour that the authorization matrix alone does not prove: separation of duties, self-approval,
-- personal-data quarantine, visibility of unpublished data, and the audit chain.
begin;
\ir 000_fixtures.sql.inc
select plan(9);

-- a user who is both editor and approver
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a8', 'both@t.test');
update app.profile set status = 'active' where user_id = '00000000-0000-0000-0000-0000000000a8';
insert into app.user_role(user_id, role) values ('00000000-0000-0000-0000-0000000000a8', 'report_editor'), ('00000000-0000-0000-0000-0000000000a8', 'approver');
insert into app.dataset(id, name, created_by, status, columns, row_count, attested_aggregate)
values ('00000000-0000-0000-0000-0000000000d3', 'own upload', '00000000-0000-0000-0000-0000000000a8', 'submitted', '[{"name":"x","type":"number"}]', 1, true);

create or replace function pg_temp.as_user(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
create or replace function pg_temp.as_admin() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- 1. separation of duties holds when self-approval is off
update app.setting set value = 'false' where key = 'allow_self_approval';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
select throws_ok($$select public.api_review_dataset('00000000-0000-0000-0000-0000000000d3', 'approve', null)$$,
  null, 'لا يمكن اعتماد بيانات رفعتِها بنفسك (مبدأ فصل المهام)', 'فصل المهام: الرافع لا يعتمد بياناته حين يكون الاعتماد الذاتي معطلاً');
select pg_temp.as_admin();

-- 2. the owner's setting allows self-approval, and it is recorded as such
update app.setting set value = 'true' where key = 'allow_self_approval';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
select lives_ok($$select public.api_review_dataset('00000000-0000-0000-0000-0000000000d3', 'approve', null)$$,
  'الاعتماد الذاتي ينجح حين يكون مسموحاً في الإعدادات');
select pg_temp.as_admin();
select is((select status::text from app.dataset where id = '00000000-0000-0000-0000-0000000000d3'), 'published', 'البيانات المعتمدة ذاتياً تصبح منشورة');
select ok(exists (select 1 from audit.event where entity_id = '00000000-0000-0000-0000-0000000000d3' and action = 'dataset.published' and (payload ->> 'self_approved')::boolean),
  'الاعتماد الذاتي مسجّل في التدقيق');

-- 3. personal data is quarantined and nothing is stored
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select is((public.api_submit_dataset('pii', null, 'p.xlsx', '{x}', '[{"x":"1023456789"}]', true)) ->> 'quarantined', 'true',
  'رقم يطابق نمط الهوية يحجز الملف');
select pg_temp.as_admin();
select is((select count(*)::int from app.dataset where name = 'pii'), 0, 'لم تُخزَّن أي صفوف من الملف المحجوز');

-- 4. an executive viewer does not see unpublished data
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.api_dataset('00000000-0000-0000-0000-0000000000d1', 10)$$, '42501', null, 'المشاهد التنفيذي لا يرى بيانات غير معتمدة');
select pg_temp.as_admin();

-- 5. a pending account has no roles
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
select is(public.api_me() -> 'roles', '[]'::jsonb, 'الحساب المعلّق بلا صلاحيات');
select pg_temp.as_admin();

-- 6. the audit chain is intact after all of the above
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select is(public.api_audit_verify() ->> 'ok', 'true', 'سلسلة التدقيق سليمة');
select pg_temp.as_admin();

select * from finish();
rollback;
