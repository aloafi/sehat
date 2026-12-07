-- Edge functions read the Anthropic key from Vault when no env secret is set. Service role only.
create or replace function public.svc_ai_key() returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'anthropic_api_key' order by s.created_at desc limit 1;
$$;
revoke all on function public.svc_ai_key() from public, anon, authenticated;
grant execute on function public.svc_ai_key() to service_role;
