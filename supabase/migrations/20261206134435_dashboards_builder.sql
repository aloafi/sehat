create table app.dashboard (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  description text check (length(description) <= 400),
  layout jsonb not null default '[]'::jsonb check (jsonb_typeof(layout) = 'array'),
  published_layout jsonb,
  published_title text,
  status text not null default 'draft' check (status in ('draft','published','changed')),
  is_home boolean not null default false,
  version int not null default 1,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  published_by uuid references auth.users(id),
  published_at timestamptz
);
create unique index dashboard_one_home on app.dashboard(is_home) where is_home;
create index dashboard_created_by on app.dashboard(created_by);
create index dashboard_updated_by on app.dashboard(updated_by);
create index dashboard_published_by on app.dashboard(published_by);
alter table app.dashboard enable row level security;

create table app.ai_insight (
  key text primary key,
  text text not null,
  model text,
  created_at timestamptz not null default now()
);
alter table app.ai_insight enable row level security;

create or replace function private.is_builder() returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['report_editor','data_steward']::app.role_name[]);
$$;
create or replace function private.is_publisher() returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['approver','platform_admin']::app.role_name[]);
$$;

create or replace function public.api_dashboards() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_b boolean; v_p boolean;
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  v_b := private.is_builder(); v_p := private.is_publisher();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id,
      'title', case when v_b or v_p then d.title else d.published_title end,
      'description', d.description, 'status', d.status, 'is_home', d.is_home,
      'updated_at', d.updated_at, 'published_at', d.published_at,
      'widgets', jsonb_array_length(case when v_b or v_p then d.layout else d.published_layout end),
      'can_edit', v_b, 'can_publish', v_p)
    order by d.is_home desc, d.updated_at desc)
    from app.dashboard d
    where v_b or v_p or d.published_layout is not null), '[]'::jsonb);
end $$;

create or replace function public.api_dashboard(p_id uuid, p_mode text default 'view') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d record; v_b boolean; v_p boolean;
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver','platform_admin']::app.role_name[]);
  v_b := private.is_builder(); v_p := private.is_publisher();
  select * into d from app.dashboard x where x.id = p_id;
  if not found then raise exception 'اللوحة غير موجودة'; end if;
  if p_mode = 'edit' then
    if not (v_b or v_p) then raise exception 'ليست لديك صلاحية تعديل اللوحات' using errcode = '42501'; end if;
    return jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description, 'layout', d.layout,
      'status', d.status, 'is_home', d.is_home, 'version', d.version, 'updated_at', d.updated_at,
      'published_at', d.published_at, 'can_publish', v_p, 'mode', 'edit');
  end if;
  if d.published_layout is null then
    if v_b or v_p then
      return jsonb_build_object('id', d.id, 'title', d.title, 'description', d.description, 'layout', d.layout,
        'status', d.status, 'is_home', d.is_home, 'version', d.version, 'mode', 'preview', 'can_publish', v_p);
    end if;
    raise exception 'اللوحة لم تُنشر بعد';
  end if;
  return jsonb_build_object('id', d.id, 'title', d.published_title, 'description', d.description, 'layout', d.published_layout,
    'status', d.status, 'is_home', d.is_home, 'published_at', d.published_at, 'mode', 'view', 'can_edit', v_b, 'can_publish', v_p);
end $$;

create or replace function public.api_home_dashboard() returns uuid
language sql stable security definer set search_path = '' as $$
  select d.id from app.dashboard d
  where d.published_layout is not null
    and private.has_any_role(array['executive_viewer','report_editor','data_steward','approver','platform_admin']::app.role_name[])
  order by d.is_home desc, d.published_at desc limit 1;
$$;

create or replace function public.api_create_dashboard(p_title text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not (private.is_builder() or private.is_publisher()) then raise exception 'ليست لديك صلاحية إنشاء اللوحات' using errcode = '42501'; end if;
  insert into app.dashboard(title, created_by, updated_by) values (left(coalesce(nullif(btrim(p_title), ''), 'لوحة جديدة'), 120), (select auth.uid()), (select auth.uid()))
  returning id into v;
  perform private.log('dashboard.created', 'dashboard', v::text, jsonb_build_object('title', p_title));
  return v;
end $$;

create or replace function public.api_save_dashboard(p_id uuid, p_title text, p_description text, p_layout jsonb, p_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  if not (private.is_builder() or private.is_publisher()) then raise exception 'ليست لديك صلاحية تعديل اللوحات' using errcode = '42501'; end if;
  if p_layout is null or jsonb_typeof(p_layout) <> 'array' or jsonb_array_length(p_layout) > 80 or octet_length(p_layout::text) > 300000 then
    raise exception 'تخطيط اللوحة غير صالح';
  end if;
  select * into d from app.dashboard x where x.id = p_id for update;
  if not found then raise exception 'اللوحة غير موجودة'; end if;
  if d.version <> p_version then
    raise exception 'عدّل شخص آخر هذه اللوحة للتو. حدّثي الصفحة لترَي آخر نسخة.' using errcode = '40001';
  end if;
  update app.dashboard x set title = left(coalesce(nullif(btrim(p_title), ''), x.title), 120),
    description = left(p_description, 400), layout = p_layout, version = x.version + 1,
    status = case when x.published_layout is null then 'draft' else 'changed' end,
    updated_by = (select auth.uid()), updated_at = now()
  where x.id = p_id;
  return jsonb_build_object('version', d.version + 1, 'status', case when d.published_layout is null then 'draft' else 'changed' end);
end $$;

create or replace function public.api_publish_dashboard(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d record; v_bad text;
begin
  if not private.is_publisher() then raise exception 'النشر للمعتمِد أو مسؤول المنصة' using errcode = '42501'; end if;
  select * into d from app.dashboard x where x.id = p_id for update;
  if not found then raise exception 'اللوحة غير موجودة'; end if;
  if jsonb_array_length(d.layout) = 0 then raise exception 'اللوحة فارغة'; end if;
  select string_agg(distinct coalesce(ds.name, w ->> 'dataset_id'), '، ') into v_bad
  from jsonb_array_elements(d.layout) w
  left join app.dataset ds on ds.id::text = w ->> 'dataset_id'
  where w ->> 'dataset_id' is not null and coalesce(ds.status::text, 'missing') <> 'published';
  if v_bad is not null then raise exception 'لا يمكن النشر قبل اعتماد البيانات: %', v_bad; end if;
  update app.dashboard x set published_layout = x.layout, published_title = x.title, status = 'published',
    published_by = (select auth.uid()), published_at = now(),
    is_home = x.is_home or not exists (select 1 from app.dashboard y where y.is_home and y.id <> x.id)
  where x.id = p_id;
  perform private.log('dashboard.published', 'dashboard', p_id::text, jsonb_build_object('title', d.title, 'widgets', jsonb_array_length(d.layout)));
  return jsonb_build_object('status', 'published');
end $$;

create or replace function public.api_set_home(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_publisher() then raise exception 'ليست لديك الصلاحية' using errcode = '42501'; end if;
  if not exists (select 1 from app.dashboard d where d.id = p_id and d.published_layout is not null) then raise exception 'انشري اللوحة أولاً'; end if;
  update app.dashboard d set is_home = false where d.is_home and d.id <> p_id;
  update app.dashboard d set is_home = true where d.id = p_id;
  perform private.log('dashboard.home', 'dashboard', p_id::text, null);
end $$;

create or replace function public.api_delete_dashboard(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from app.dashboard x where x.id = p_id;
  if not found then raise exception 'اللوحة غير موجودة'; end if;
  if not (private.has_any_role(array['platform_admin']::app.role_name[])
          or (d.published_layout is null and d.created_by = (select auth.uid()))) then
    raise exception 'ليست لديك صلاحية حذف هذه اللوحة' using errcode = '42501';
  end if;
  delete from app.dashboard x where x.id = p_id;
  perform private.log('dashboard.deleted', 'dashboard', p_id::text, jsonb_build_object('title', d.title));
end $$;

create or replace function public.api_widget_conversation(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (select jsonb_build_object('id', c.id,
      'messages', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'at', m.created_at) order by m.id)
                            from app.ai_message m where m.conversation_id = c.id), '[]'::jsonb))
    from app.ai_conversation c
    where c.user_id = (select auth.uid()) and c.scope ->> 'key' = p_key
    order by c.updated_at desc limit 1);
$$;

create or replace function public.svc_insight_get(p_key text) returns text
language sql stable security definer set search_path = '' as $$ select i.text from app.ai_insight i where i.key = p_key; $$;
create or replace function public.svc_insight_put(p_key text, p_text text, p_model text) returns void
language sql security definer set search_path = '' as $$
  insert into app.ai_insight(key, text, model) values (p_key, left(p_text, 1000), p_model)
  on conflict (key) do update set text = excluded.text, model = excluded.model, created_at = now();
$$;

revoke all on function private.is_builder(), private.is_publisher() from public, anon, authenticated;
revoke all on function public.api_dashboards(), public.api_dashboard(uuid, text), public.api_home_dashboard(), public.api_create_dashboard(text),
  public.api_save_dashboard(uuid, text, text, jsonb, int), public.api_publish_dashboard(uuid), public.api_set_home(uuid),
  public.api_delete_dashboard(uuid), public.api_widget_conversation(text) from public, anon;
grant execute on function public.api_dashboards(), public.api_dashboard(uuid, text), public.api_home_dashboard(), public.api_create_dashboard(text),
  public.api_save_dashboard(uuid, text, text, jsonb, int), public.api_publish_dashboard(uuid), public.api_set_home(uuid),
  public.api_delete_dashboard(uuid), public.api_widget_conversation(text) to authenticated;
revoke all on function public.svc_insight_get(text), public.svc_insight_put(text, text, text) from public, anon, authenticated;
grant execute on function public.svc_insight_get(text), public.svc_insight_put(text, text, text) to service_role;

-- A starter CEO dashboard built from the synthetic dataset (draft until published)
insert into app.dashboard(title, description, layout)
select 'لوحة الرئيس التنفيذي', 'لوحة أولية مبنية من البيانات التجريبية — عدّليها من الاستوديو',
  jsonb_build_array(
    jsonb_build_object('id','w1','kind','section','title','الطوارئ','size','full'),
    jsonb_build_object('id','w2','kind','chart','dataset_id',d.id,'size','s','visual',jsonb_build_object('type','kpi','title','إجمالي زيارات الطوارئ','y','عدد الزيارات','agg','sum','why','حجم الطلب')),
    jsonb_build_object('id','w3','kind','chart','dataset_id',d.id,'size','s','visual',jsonb_build_object('type','kpi','title','متوسط الانتظار','y','متوسط الانتظار (دقيقة)','agg','avg','why','تجربة المريض')),
    jsonb_build_object('id','w4','kind','chart','dataset_id',d.id,'size','l','visual',jsonb_build_object('type','line','title','الزيارات شهرياً حسب الفئة العمرية','x','الشهر','y','عدد الزيارات','group','الفئة العمرية','agg','sum','why','الاتجاه الزمني')),
    jsonb_build_object('id','w5','kind','chart','dataset_id',d.id,'size','m','visual',jsonb_build_object('type','bar','title','الزيارات حسب المنشأة','x','المنشأة','y','عدد الزيارات','agg','sum','sort','desc','why','مقارنة المنشآت')),
    jsonb_build_object('id','w6','kind','chart','dataset_id',d.id,'size','m','visual',jsonb_build_object('type','heatmap','title','متوسط الانتظار: المنشأة × الفئة','x','المنشأة','group','الفئة العمرية','y','متوسط الانتظار (دقيقة)','agg','avg','why','أين يتركز الانتظار'))
  )
from app.dataset d where d.is_synthetic limit 1;