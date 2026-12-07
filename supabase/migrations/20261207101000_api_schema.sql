-- DEC-04 / ADR-0002: a dedicated, exposed `api` schema for the function surface.
-- Every public.api_* function moves to api.<name> (prefix dropped). public.api_* stays as a thin DEPRECATED wrapper with
-- the same signature, so the web app and edge functions keep working until "Exposed schemas" is switched to `api`
-- (docs/runbooks/expose-api-schema.md). Wrappers are removed in phase H.
-- Tables stay in `app` (already unexposed). No data is touched.
-- down: supabase/migrations/down/20261207101000_api_schema.down.sql

create schema if not exists api;
revoke all on schema api from public;
grant usage on schema api to authenticated, service_role;

do $$
declare
  f record;
  v_new text;
  v_args text;
  v_call text;
  v_ret text;
begin
  for f in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as ident, pg_get_function_arguments(p.oid) as args,
           pg_get_function_result(p.oid) as ret,
           (select array_agg(n order by o) from unnest(p.proargnames) with ordinality as a(n, o)) as names
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'api\_%' and p.prokind = 'f'
  loop
    v_new := substr(f.proname, 5);
    execute format('alter function public.%I(%s) set schema api', f.proname, f.ident);
    execute format('alter function api.%I(%s) rename to %I', f.proname, f.ident, v_new);
    execute format('revoke all on function api.%I(%s) from public, anon', v_new, f.ident);
    execute format('grant execute on function api.%I(%s) to authenticated, service_role', v_new, f.ident);

    -- named-argument pass-through keeps defaults working exactly as before
    select coalesce(string_agg(format('%1$I => %1$I', n), ', '), '') into v_call from unnest(f.names) n;
    v_ret := f.ret;
    execute format(
      'create function public.%I(%s) returns %s language sql security invoker set search_path = '''' as $w$ select api.%I(%s) $w$',
      f.proname, f.args, v_ret, v_new, v_call);
    execute format('comment on function public.%I(%s) is %L', f.proname, f.ident,
      'DEPRECATED: transitional wrapper for api.' || v_new || ' (ADR-0002). Removed in phase H.');
    execute format('revoke all on function public.%I(%s) from public, anon', f.proname, f.ident);
    execute format('grant execute on function public.%I(%s) to authenticated, service_role', f.proname, f.ident);
  end loop;
end $$;

-- No privileges on tables by default, now or for tables created later.
revoke all on all tables in schema app from anon, authenticated;
revoke all on all sequences in schema app from anon, authenticated;
alter default privileges in schema app revoke all on tables from public, anon, authenticated;
alter default privileges in schema app revoke all on sequences from public, anon, authenticated;
alter default privileges in schema api revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

-- Any table created in `app` gets row level security immediately (defence in depth; access is via api.* only).
create or replace function private.app_force_rls() returns event_trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select * from pg_event_trigger_ddl_commands()
           where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') and schema_name = 'app' loop
    execute format('alter table %s enable row level security', r.object_identity);
  end loop;
end $$;
revoke all on function private.app_force_rls() from public, anon, authenticated;
drop event trigger if exists app_force_rls;
create event trigger app_force_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function private.app_force_rls();
