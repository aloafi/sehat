-- Applied 2026-12-07 as migration "dataset_history".
-- Read-only history of one dataset from the hash-chained audit log, for anyone allowed to see the dataset.
-- Payloads already hold only summaries (never cell values); only whitelisted keys are returned.
create or replace function public.api_dataset_history(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_dataset(p_id) then raise exception 'ليست لديك صلاحية لهذه البيانات' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'at', e.at, 'actor', coalesce(e.actor_email, 'النظام'), 'action', e.action,
      'detail', case e.action
        when 'dataset.edited' then jsonb_build_object('ops', e.payload -> 'ops', 'was_published', e.payload -> 'was_published')
        when 'dataset.organized' then jsonb_build_object('from', e.payload -> 'from', 'to', e.payload -> 'to')
        when 'dataset.published' then jsonb_build_object('self_approved', e.payload -> 'self_approved')
        when 'dataset.rejected' then jsonb_build_object('note', e.payload -> 'note')
        when 'dataset.column_corrected' then jsonb_build_object('column', e.payload -> 'column')
        when 'dataset.edit_accepted' then jsonb_build_object('self_approved', e.payload -> 'self_approved')
        when 'dataset.submitted' then jsonb_build_object('rows', e.payload -> 'rows')
        else '{}'::jsonb end
    ) order by e.at desc, e.id desc)
    from (select * from audit.event x where x.entity = 'dataset' and x.entity_id = p_id::text order by x.at desc, x.id desc limit 100) e
  ), '[]'::jsonb);
end $$;
revoke all on function public.api_dataset_history(uuid) from public, anon;
grant execute on function public.api_dataset_history(uuid) to authenticated;
