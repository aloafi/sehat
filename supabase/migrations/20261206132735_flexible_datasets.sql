create table app.dataset (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  description text check (length(description) <= 600),
  source_file text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  status app.batch_status not null default 'submitted',
  is_synthetic boolean not null default false,
  columns jsonb not null,
  row_count int not null default 0,
  attested_aggregate boolean not null default false,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  viz jsonb,
  viz_source text,
  viz_at timestamptz,
  constraint dataset_sod check (reviewed_by is null or created_by is null or reviewed_by <> created_by)
);
create index dataset_created_by on app.dataset(created_by);
create index dataset_reviewed_by on app.dataset(reviewed_by);

create table app.dataset_row (
  dataset_id uuid not null references app.dataset(id) on delete cascade,
  row_no int not null,
  data jsonb not null,
  primary key (dataset_id, row_no)
);
alter table app.dataset enable row level security;
alter table app.dataset_row enable row level security;

create or replace function private.pii_header(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p ~* '(patient|mrn|medical.?record|national.?id|nid|iqama|passport|phone|mobile|e-?mail|dob|birth|address|first.?name|last.?name|full.?name|family.?name|person.?name|^name$|هوية|إقامة|اقامة|جواز|جوال|هاتف|ميلاد|بريد|عنوان|اسم المريض|المريض|الاسم الكامل|اسم العائلة|الاسم الأول|^الاسم$|^اسم$|ملف طبي|رقم الملف)';
$$;

create or replace function private.pii_value(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p ~ '(^|[^0-9])[12][0-9]{9}([^0-9]|$)' then 'نمط رقم هوية/إقامة'
    when p ~ '(^|[^0-9])(\+?966|0)5[0-9]{8}([^0-9]|$)' then 'نمط رقم جوال'
    when p ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' then 'نمط بريد إلكتروني'
  end;
$$;

-- viewer visibility: published datasets for data roles; all datasets for editors/stewards/approvers/admin
create or replace function private.can_see_dataset(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app.dataset d where d.id = p_id and (
      (d.status = 'published' and private.has_any_role(array['executive_viewer','report_editor','data_steward','approver']::app.role_name[]))
      or private.has_any_role(array['report_editor','data_steward','approver','platform_admin']::app.role_name[])));
$$;

create or replace function public.api_submit_dataset(p_name text, p_description text, p_file text, p_columns text[], p_rows jsonb, p_attest boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_n int; v_pii jsonb; v_cols jsonb := '[]'::jsonb; c text;
  nn int; nnum int; ndate int; ndist int; v_type text; v_extra text;
begin
  perform private.require_any(array['report_editor','data_steward']::app.role_name[]);
  if not coalesce(p_attest, false) then raise exception 'يلزم تأكيد أن الملف بيانات مجمّعة لا سجلات أفراد'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'اسم مجموعة البيانات مطلوب'; end if;
  if p_columns is null or cardinality(p_columns) = 0 or cardinality(p_columns) > 50 then raise exception 'عدد الأعمدة يجب أن يكون بين 1 و50'; end if;
  if exists (select 1 from unnest(p_columns) x where btrim(x) = '' or length(x) > 60) then raise exception 'أسماء الأعمدة غير صالحة'; end if;
  if (select count(distinct x) from unnest(p_columns) x) <> cardinality(p_columns) then raise exception 'أسماء الأعمدة مكررة'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'صيغة الصفوف غير صالحة'; end if;
  v_n := jsonb_array_length(p_rows);
  if v_n = 0 or v_n > 10000 then raise exception 'عدد الصفوف يجب أن يكون بين 1 و10000'; end if;

  select string_agg(distinct k, '، ') into v_extra
  from jsonb_array_elements(p_rows) r, jsonb_object_keys(case when jsonb_typeof(r) = 'object' then r else '{}'::jsonb end) k
  where not (k = any(p_columns));
  if v_extra is not null then raise exception 'أعمدة غير مُعلنة في الصفوف: %', left(v_extra, 200); end if;

  select coalesce(jsonb_agg(distinct f), '[]'::jsonb) into v_pii from (
    select 'عمود يُشتبه أنه بيانات شخصية: ' || x as f from unnest(p_columns) x where private.pii_header(x)
    union all
    select private.pii_value(e.value #>> '{}') from jsonb_array_elements(p_rows) r, jsonb_each(r) e
    where jsonb_typeof(e.value) = 'string' and private.pii_value(e.value #>> '{}') is not null
  ) s where f is not null;

  if jsonb_array_length(v_pii) > 0 then
    perform private.log('dataset.quarantined', 'dataset', null, jsonb_build_object('name', p_name, 'rows', v_n, 'findings', v_pii));
    return jsonb_build_object('status', 'rejected', 'quarantined', true, 'findings', v_pii);
  end if;

  foreach c in array p_columns loop
    select count(*) filter (where x is not null and btrim(x) <> ''),
           count(*) filter (where btrim(x) ~ '^-?[0-9]+(\.[0-9]+)?$'),
           count(*) filter (where btrim(x) ~ '^[0-9]{4}-(0[1-9]|1[0-2])(-[0-3][0-9])?$'),
           count(distinct btrim(x)) filter (where x is not null and btrim(x) <> '')
    into nn, nnum, ndate, ndist
    from (select r ->> c as x from jsonb_array_elements(p_rows) r) s;
    v_type := case
      when nn = 0 then 'empty'
      when ndate = nn then 'date'
      when nnum = nn then 'number'
      when ndist <= 60 then 'category'
      else 'text' end;
    v_cols := v_cols || jsonb_build_array(jsonb_build_object('name', c, 'type', v_type, 'distinct', ndist, 'filled', nn));
  end loop;

  insert into app.dataset(name, description, source_file, created_by, status, columns, row_count, attested_aggregate)
  values (btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), left(p_file, 200), (select auth.uid()), 'submitted', v_cols, v_n, true)
  returning id into v_id;

  insert into app.dataset_row(dataset_id, row_no, data)
  select v_id, t.rn::int, t.obj from jsonb_array_elements(p_rows) with ordinality as t(obj, rn);

  perform private.log('dataset.submitted', 'dataset', v_id::text, jsonb_build_object('name', p_name, 'rows', v_n, 'columns', cardinality(p_columns)));
  return jsonb_build_object('status', 'submitted', 'quarantined', false, 'id', v_id, 'columns', v_cols);
end $$;

create or replace function public.api_datasets() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_all boolean; v_appr boolean;
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  v_all := private.has_any_role(array['report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  v_appr := private.has_any_role(array['approver']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'name', d.name, 'description', d.description, 'file', d.source_file, 'status', d.status,
      'rows', d.row_count, 'columns', d.columns, 'synthetic', d.is_synthetic, 'created_at', d.created_at,
      'created_by', coalesce(pc.email, 'النظام'), 'reviewed_by', pr.email, 'reviewed_at', d.reviewed_at, 'note', d.review_note,
      'has_viz', d.viz is not null, 'mine', d.created_by = (select auth.uid()),
      'can_review', v_appr and d.status = 'submitted' and d.created_by is distinct from (select auth.uid()))
    order by d.created_at desc)
    from app.dataset d
    left join app.profile pc on pc.user_id = d.created_by
    left join app.profile pr on pr.user_id = d.reviewed_by
    where v_all or d.status = 'published'), '[]'::jsonb);
end $$;

create or replace function public.api_dataset(p_id uuid, p_limit int default 10000) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_dataset(p_id) then raise exception 'ليست لديك صلاحية لهذه البيانات' using errcode = '42501'; end if;
  return (select jsonb_build_object(
      'id', d.id, 'name', d.name, 'description', d.description, 'status', d.status, 'synthetic', d.is_synthetic,
      'columns', d.columns, 'rows_count', d.row_count, 'viz', d.viz, 'viz_source', d.viz_source, 'viz_at', d.viz_at,
      'created_at', d.created_at,
      'rows', coalesce((select jsonb_agg(r.data order by r.row_no) from (
                 select x.data, x.row_no from app.dataset_row x where x.dataset_id = d.id order by x.row_no
                 limit least(greatest(p_limit, 1), 10000)) r), '[]'::jsonb))
    from app.dataset d where d.id = p_id);
end $$;

create or replace function public.api_save_viz(p_id uuid, p_viz jsonb, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_see_dataset(p_id) then raise exception 'ليست لديك صلاحية لهذه البيانات' using errcode = '42501'; end if;
  if jsonb_typeof(p_viz) <> 'object' or octet_length(p_viz::text) > 20000 then raise exception 'مواصفة عرض غير صالحة'; end if;
  update app.dataset d set viz = p_viz, viz_source = left(p_source, 20), viz_at = now() where d.id = p_id;
end $$;

create or replace function public.api_review_dataset(p_id uuid, p_decision text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  if p_decision not in ('approve','reject') then raise exception 'قرار غير صالح'; end if;
  select * into d from app.dataset x where x.id = p_id for update;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if d.status <> 'submitted' then raise exception 'ليست بانتظار الاعتماد'; end if;
  if d.created_by = (select auth.uid()) then raise exception 'لا يمكن اعتماد بيانات رفعتِها بنفسك (مبدأ فصل المهام)'; end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then raise exception 'سبب الرفض مطلوب'; end if;
  update app.dataset x set status = case when p_decision = 'approve' then 'published'::app.batch_status else 'rejected'::app.batch_status end,
    reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(p_note, 1000)
  where x.id = p_id;
  perform private.log(case when p_decision = 'approve' then 'dataset.published' else 'dataset.rejected' end, 'dataset', p_id::text,
                      jsonb_build_object('name', d.name, 'note', left(p_note, 1000)));
  return jsonb_build_object('status', case when p_decision = 'approve' then 'published' else 'rejected' end);
end $$;

create or replace function public.api_delete_dataset(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from app.dataset x where x.id = p_id;
  if not found then raise exception 'مجموعة البيانات غير موجودة'; end if;
  if not (private.has_any_role(array['platform_admin']::app.role_name[])
          or (d.created_by = (select auth.uid()) and d.status <> 'published' and private.has_any_role(array['report_editor','data_steward']::app.role_name[]))) then
    raise exception 'ليست لديك صلاحية لحذف هذه البيانات' using errcode = '42501';
  end if;
  delete from app.dataset x where x.id = p_id;
  perform private.log('dataset.deleted', 'dataset', p_id::text, jsonb_build_object('name', d.name, 'rows', d.row_count));
end $$;

create or replace function public.api_synthetic_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  return jsonb_build_object(
    'kpi_values', (select count(*) from app.fact_kpi f where f.is_synthetic),
    'datasets', (select count(*) from app.dataset d where d.is_synthetic));
end $$;

create or replace function public.api_delete_synthetic(p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_f int; v_b int; v_d int;
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  if p_confirm is distinct from 'حذف' then raise exception 'اكتبي كلمة «حذف» للتأكيد'; end if;
  delete from app.fact_kpi f where f.is_synthetic; get diagnostics v_f = row_count;
  delete from app.upload_batch b where b.is_synthetic and not exists (select 1 from app.fact_kpi f where f.batch_id = b.id);
  get diagnostics v_b = row_count;
  delete from app.dataset d where d.is_synthetic; get diagnostics v_d = row_count;
  perform private.log('synthetic.deleted', 'system', null, jsonb_build_object('kpi_values', v_f, 'batches', v_b, 'datasets', v_d));
  return jsonb_build_object('kpi_values', v_f, 'batches', v_b, 'datasets', v_d);
end $$;

revoke all on function private.pii_header(text), private.pii_value(text), private.can_see_dataset(uuid) from public, anon, authenticated;
revoke all on function public.api_submit_dataset(text, text, text, text[], jsonb, boolean), public.api_datasets(), public.api_dataset(uuid, int),
  public.api_save_viz(uuid, jsonb, text), public.api_review_dataset(uuid, text, text), public.api_delete_dataset(uuid),
  public.api_synthetic_summary(), public.api_delete_synthetic(text) from public, anon;
grant execute on function public.api_submit_dataset(text, text, text, text[], jsonb, boolean), public.api_datasets(), public.api_dataset(uuid, int),
  public.api_save_viz(uuid, jsonb, text), public.api_review_dataset(uuid, text, text), public.api_delete_dataset(uuid),
  public.api_synthetic_summary(), public.api_delete_synthetic(text) to authenticated;