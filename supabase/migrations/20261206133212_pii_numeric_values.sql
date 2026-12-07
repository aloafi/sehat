create or replace function private.pii_value(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p ~ '(^|[^0-9.])[12][0-9]{9}([^0-9.]|$)' then 'نمط رقم هوية/إقامة'
    when p ~ '(^|[^0-9])(\+?966|0)5[0-9]{8}([^0-9]|$)' or p ~ '^(966)?5[0-9]{8}$' then 'نمط رقم جوال'
    when p ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' then 'نمط بريد إلكتروني'
  end;
$$;
revoke all on function private.pii_value(text) from public, anon, authenticated;

do $$
declare v_def text;
begin
  select pg_get_functiondef('public.api_submit_dataset(text,text,text,text[],jsonb,boolean)'::regprocedure) into v_def;
  v_def := replace(v_def, $q$where jsonb_typeof(e.value) = 'string' and private.pii_value(e.value #>> '{}') is not null$q$,
                          $q$where jsonb_typeof(e.value) in ('string','number') and private.pii_value(e.value #>> '{}') is not null$q$);
  execute v_def;
end $$;
