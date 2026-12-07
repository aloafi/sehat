-- Reverts 20261207101000: moves api.* back to public.api_* and removes the wrappers, the event trigger and the schema.
drop event trigger if exists app_force_rls;
drop function if exists private.app_force_rls();
do $$
declare f record;
begin
  for f in select p.proname, pg_get_function_identity_arguments(p.oid) ident from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'api\_%' and obj_description(p.oid, 'pg_proc') like 'DEPRECATED: transitional wrapper%' loop
    execute format('drop function public.%I(%s)', f.proname, f.ident);
  end loop;
  for f in select p.proname, pg_get_function_identity_arguments(p.oid) ident from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' loop
    execute format('alter function api.%I(%s) rename to %I', f.proname, f.ident, 'api_' || f.proname);
    execute format('alter function api.%I(%s) set schema public', 'api_' || f.proname, f.ident);
  end loop;
end $$;
drop schema if exists api;
