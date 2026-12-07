-- Users can correct how a column is interpreted. Original values are never touched; only metadata changes.
create or replace function public.api_update_dataset_column(p_id uuid, p_name text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cols jsonb; v_new jsonb; v_clean jsonb := '{}'::jsonb; k text;
begin
  if not private.has_any_role(array['report_editor','data_steward','platform_admin']::app.role_name[]) then
    raise exception 'تصحيح تصنيف الأعمدة لمصمم اللوحات أو أمين البيانات' using errcode = '42501';
  end if;
  select d.columns into v_cols from app.dataset d where d.id = p_id for update;
  if v_cols is null then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if not exists (select 1 from jsonb_array_elements(v_cols) c where c ->> 'name' = p_name) then raise exception 'العمود غير موجود'; end if;
  if jsonb_typeof(p_patch) <> 'object' then raise exception 'تعديل غير صالح'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('display','role','semantic','unit','direction','target','confirmed') then raise exception 'حقل غير مسموح: %', k; end if;
  end loop;
  if p_patch ? 'role' and not (p_patch ->> 'role' in ('measure','dimension','time','identifier','target','text')) then raise exception 'دور غير صالح'; end if;
  if p_patch ? 'direction' and not (p_patch ->> 'direction' in ('higher','lower','target','neutral','undefined')) then raise exception 'اتجاه غير صالح'; end if;
  if p_patch ? 'target' and jsonb_typeof(p_patch -> 'target') not in ('number','null') then raise exception 'المستهدف يجب أن يكون رقماً'; end if;
  if p_patch ? 'display' and length(p_patch ->> 'display') > 60 then raise exception 'الاسم طويل'; end if;
  if p_patch ? 'unit' and length(p_patch ->> 'unit') > 20 then raise exception 'الوحدة طويلة'; end if;
  v_clean := p_patch;
  select jsonb_agg(case when c ->> 'name' = p_name then jsonb_strip_nulls(c || v_clean) else c end order by o)
  into v_new from jsonb_array_elements(v_cols) with ordinality as t(c, o);
  update app.dataset d set columns = v_new, viz = null where d.id = p_id;
  perform private.log('dataset.column_corrected', 'dataset', p_id::text, jsonb_build_object('column', p_name, 'patch', p_patch));
  return v_new;
end $$;
revoke all on function public.api_update_dataset_column(uuid, text, jsonb) from public, anon;
grant execute on function public.api_update_dataset_column(uuid, text, jsonb) to authenticated;
