-- Authorization matrix: every API function × every role (plus a pending account and an anonymous caller).
-- The expected column is the specification; a failing line is an authorization gap.
begin;
\ir 000_fixtures.sql.inc

create temp table who(label text primary key, uid uuid);
insert into who values
  ('exec', '00000000-0000-0000-0000-0000000000a1'), ('editor', '00000000-0000-0000-0000-0000000000a2'),
  ('steward', '00000000-0000-0000-0000-0000000000a3'), ('approver', '00000000-0000-0000-0000-0000000000a4'),
  ('admin', '00000000-0000-0000-0000-0000000000a5'), ('auditor', '00000000-0000-0000-0000-0000000000a6'),
  ('pending', '00000000-0000-0000-0000-0000000000a7'), ('anon', null);

-- fn | call | roles that must be allowed ('*' = every signed-in account, including pending)
create temp table spec(fn text primary key, call text, allowed text[]);
insert into spec values
  ('api_me',                    $$select public.api_me()$$,                                                                 '{*}'),
  ('api_orgs',                  $$select public.api_orgs()$$,                                                               '{exec,editor,steward,approver,admin,auditor}'),
  ('api_kpis',                  $$select public.api_kpis()$$,                                                               '{exec,editor,steward,approver,admin,auditor}'),
  ('api_kpi_values',            $$select public.api_kpi_values('2026-01-01', '2026-02-01', null)$$,                         '{exec,editor,steward,approver}'),
  ('api_kpi_by_unit',           $$select public.api_kpi_by_unit('2026-01-01', 'BED_OCC', null)$$,                           '{exec,editor,steward,approver}'),
  ('api_submit_batch',          $$select public.api_submit_batch('f.xlsx', '[]'::jsonb, null)$$,                            '{editor,steward}'),
  ('api_batches',               $$select public.api_batches()$$,                                                            '{editor,steward,approver,admin,auditor}'),
  ('api_batch_rows',            $$select public.api_batch_rows('00000000-0000-0000-0000-0000000000c1')$$,                   '{editor,steward,approver,auditor}'),
  ('api_review_batch',          $$select public.api_review_batch('00000000-0000-0000-0000-0000000000c1', 'reject', 'x')$$,  '{approver}'),
  ('api_audit',                 $$select public.api_audit(5)$$,                                                             '{admin,auditor}'),
  ('api_audit_verify',          $$select public.api_audit_verify()$$,                                                       '{admin,auditor}'),
  ('api_users',                 $$select public.api_users()$$,                                                              '{admin}'),
  ('api_set_role',              $$select public.api_set_role('00000000-0000-0000-0000-0000000000a7', 'auditor', true)$$,    '{admin}'),
  ('api_activate_user',         $$select public.api_activate_user('00000000-0000-0000-0000-0000000000a7', '{auditor}')$$,   '{admin}'),
  ('api_set_user_status',       $$select public.api_set_user_status('00000000-0000-0000-0000-0000000000a1', 'disabled')$$,  '{admin}'),
  ('api_submit_dataset',        $$select public.api_submit_dataset('n', null, 'f.xlsx', '{x}', '[{"x":"1"}]', true)$$,      '{editor,steward}'),
  ('api_datasets',              $$select public.api_datasets()$$,                                                           '{exec,editor,steward,approver,admin}'),
  ('api_dataset',               $$select public.api_dataset('00000000-0000-0000-0000-0000000000d2', 10)$$,                  '{exec,editor,steward,approver,admin}'),
  ('api_dataset_history',       $$select public.api_dataset_history('00000000-0000-0000-0000-0000000000d2')$$,              '{exec,editor,steward,approver,admin}'),
  ('api_save_viz',              $$select public.api_save_viz('00000000-0000-0000-0000-0000000000d2', '{}'::jsonb, 'user')$$, '{exec,editor,steward,approver,admin}'),
  ('api_review_dataset',        $$select public.api_review_dataset('00000000-0000-0000-0000-0000000000d1', 'reject', 'x')$$, '{approver}'),
  ('api_review_datasets',       $$select public.api_review_datasets('{00000000-0000-0000-0000-0000000000d1}', 'reject', 'x')$$, '{approver}'),
  ('api_delete_dataset',        $$select public.api_delete_dataset('00000000-0000-0000-0000-0000000000d1')$$,               '{editor,admin}'),
  ('api_synthetic_summary',     $$select public.api_synthetic_summary()$$,                                                  '{admin}'),
  ('api_delete_synthetic',      $$select public.api_delete_synthetic('لا')$$,                                               '{admin}'),
  ('api_update_dataset_column', $$select public.api_update_dataset_column('00000000-0000-0000-0000-0000000000d1', 'x', '{"unit":"u"}')$$, '{editor,steward,admin}'),
  ('api_organize_dataset',      $$select public.api_organize_dataset('00000000-0000-0000-0000-0000000000d1', 'n2', null)$$, '{editor,steward,admin}'),
  ('api_rename_folder',         $$select public.api_rename_folder('fx', 'fx2')$$,                                           '{editor,steward,admin}'),
  ('api_edit_dataset',          $$select public.api_edit_dataset('00000000-0000-0000-0000-0000000000d1', '[{"k":"set_cell","row":1,"col":"x","value":2}]')$$, '{editor,steward,admin}'),
  ('api_accept_dataset_edit',   $$select public.api_accept_dataset_edit('00000000-0000-0000-0000-0000000000d2')$$,          '{approver}'),
  ('api_conversations',         $$select public.api_conversations()$$,                                                      '{*}'),
  ('api_conversation',          $$select public.api_conversation('00000000-0000-0000-0000-0000000000e1')$$,                 '{*}'),
  ('api_delete_conversation',   $$select public.api_delete_conversation('00000000-0000-0000-0000-0000000000e1')$$,          '{*}'),
  ('api_widget_conversation',   $$select public.api_widget_conversation('k')$$,                                             '{*}'),
  ('api_dashboards',            $$select public.api_dashboards()$$,                                                         '{exec,editor,steward,approver,admin}'),
  ('api_dashboard',             $$select public.api_dashboard('00000000-0000-0000-0000-0000000000b1', 'edit')$$,            '{editor,steward,approver,admin}'),
  ('api_home_dashboard',        $$select public.api_home_dashboard()$$,                                                     '{*}'),
  ('api_create_dashboard',      $$select public.api_create_dashboard('t')$$,                                                '{editor,steward,approver,admin}'),
  ('api_save_dashboard',        $$select public.api_save_dashboard('00000000-0000-0000-0000-0000000000b1', 't', null, '[]', 1)$$, '{editor,steward,approver,admin}'),
  ('api_publish_dashboard',     $$select public.api_publish_dashboard('00000000-0000-0000-0000-0000000000b1')$$,            '{approver,admin}'),
  ('api_set_home',              $$select public.api_set_home('00000000-0000-0000-0000-0000000000b1')$$,                     '{approver,admin}'),
  ('api_delete_dashboard',      $$select public.api_delete_dashboard('00000000-0000-0000-0000-0000000000b1')$$,             '{editor,admin}'),
  ('api_archive_dataset',       $$select public.api_archive_dataset('00000000-0000-0000-0000-0000000000d1', 'x')$$,         '{editor,admin}'),
  ('api_restore_dataset',       $$select public.api_restore_dataset('00000000-0000-0000-0000-0000000000d4')$$,              '{editor,admin}'),
  ('api_restore_dashboard',     $$select public.api_restore_dashboard('00000000-0000-0000-0000-0000000000b2')$$,            '{editor,admin}'),
  ('api_archive',               $$select public.api_archive()$$,                                                            '{editor,steward,approver,admin}'),
  ('api_dataset_versions',      $$select public.api_dataset_versions('00000000-0000-0000-0000-0000000000d2')$$,             '{exec,editor,steward,approver,admin}'),
  ('api_restore_dataset_version', $$select public.api_restore_dataset_version('00000000-0000-0000-0000-0000000000d1', 1)$$, '{editor,steward,admin}'),
  ('api_propose_disclosure_class', $$select public.api_propose_disclosure_class('00000000-0000-0000-0000-0000000000d2', 'operational', 'مؤشرات تشغيلية')$$, '{steward,admin}'),
  ('api_approve_disclosure_class',  $$select public.api_approve_disclosure_class('00000000-0000-0000-0000-0000000000d2')$$, '{approver}'),
  -- dangerous: nobody without MFA (aal2), not even an admin
  ('api_request_hard_delete',   $$select public.api_request_hard_delete('dataset', '00000000-0000-0000-0000-0000000000d4', 'سبب مكتوب كافٍ للحذف')$$, '{}'),
  ('api_approve_hard_delete',   $$select public.api_approve_hard_delete('00000000-0000-0000-0000-0000000000f1')$$,          '{}'),
  -- service functions: only the edge functions (service_role) may call them; no signed-in user may
  ('svc_ai_gate',               $$select public.svc_ai_gate('00000000-0000-0000-0000-0000000000a1')$$,                      '{}'),
  ('svc_ai_key',                $$select public.svc_ai_key()$$,                                                             '{}'),
  ('svc_ai_log',                $$select public.svc_ai_log('00000000-0000-0000-0000-0000000000a1', 'x', null)$$,            '{}'),
  ('svc_ai_history',            $$select public.svc_ai_history('00000000-0000-0000-0000-0000000000a1', null, 1)$$,          '{}'),
  ('svc_ai_append',             $$select public.svc_ai_append('00000000-0000-0000-0000-0000000000a1', null, 't', null, 'q', 'a', null)$$, '{}'),
  ('svc_insight_get',           $$select public.svc_insight_get('k')$$,                                                     '{}'),
  ('svc_insight_put',           $$select public.svc_insight_put('k', 't', 'm')$$,                                           '{}');

select plan((select count(*)::int from spec) * (select count(*)::int from who) + 1);

-- every function exposed to signed-in users is covered by the spec
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'api\_%' or p.proname like 'svc\_%') and p.proname not in (select fn from spec)),
  null, 'كل دوال api_ وsvc_ مغطاة في مصفوفة الصلاحيات');

select is(pg_temp.try_as(w.uid, s.call),
          case when w.label = 'anon' then 'denied'
               when '*' = any(s.allowed) or w.label = any(s.allowed) then 'ok'
               else 'denied' end,
          format('%s × %s', s.fn, w.label))
from spec s cross join who w
order by s.fn, w.label;

select * from finish();
rollback;
