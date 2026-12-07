-- The API surface (DEC-04 / ADR-0002): what is exposed, to whom, and the guarantees on every function.
begin;
\ir 000_fixtures.sql.inc
select plan(9);

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'api'),
          (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'api\_%'),
  'لكل دالة في api غلاف انتقالي في public');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' and not (p.prosecdef and 'search_path=""' = any(coalesce(p.proconfig, '{}')))), 0,
  'كل دوال api: SECURITY DEFINER وsearch_path فارغ');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('api', 'public', 'private') and has_function_privilege('anon', p.oid, 'execute')), 0,
  'المستخدم المجهول لا ينفّذ أي دالة');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')), 0,
  'المستخدم المسجّل لا ينفّذ دوال private مباشرة');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'svc\_%' and has_function_privilege('authenticated', p.oid, 'execute')), 0,
  'دوال svc_ للخدمة وحدها');
select ok(not has_schema_privilege('authenticated', 'app', 'usage') and not has_schema_privilege('anon', 'app', 'usage'),
  'مخطط app غير قابل للوصول للمستخدمين');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('app', 'audit', 'public', 'api') and c.relkind in ('r', 'v', 'm')
             and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))), 0,
  'لا جدول ولا عرض قابل للقراءة مباشرة');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'app' and c.relkind = 'r' and not c.relrowsecurity), 0, 'RLS مفعّل على كل جداول app');

create table app.zz_probe(id int);
select ok((select relrowsecurity from pg_class where oid = 'app.zz_probe'::regclass), 'أي جدول جديد في app يُفعَّل عليه RLS تلقائياً');

select * from finish();
rollback;
