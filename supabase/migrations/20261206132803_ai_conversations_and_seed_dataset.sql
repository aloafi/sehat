create table app.ai_conversation (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'محادثة جديدة',
  scope jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_conversation_user on app.ai_conversation(user_id, updated_at desc);
create table app.ai_message (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references app.ai_conversation(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index ai_message_conv on app.ai_message(conversation_id, id);
create index ai_message_user_day on app.ai_message(user_id, created_at);
alter table app.ai_conversation enable row level security;
alter table app.ai_message enable row level security;

-- user-facing
create or replace function public.api_conversations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'يلزم تسجيل الدخول'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'scope', c.scope, 'updated_at', c.updated_at) order by c.updated_at desc)
    from (select * from app.ai_conversation x where x.user_id = (select auth.uid()) order by x.updated_at desc limit 100) c), '[]'::jsonb);
end $$;

create or replace function public.api_conversation(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from app.ai_conversation c where c.id = p_id and c.user_id = (select auth.uid())) then
    raise exception 'المحادثة غير موجودة';
  end if;
  return (select jsonb_build_object('id', c.id, 'title', c.title, 'scope', c.scope,
     'messages', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'at', m.created_at) order by m.id)
                           from app.ai_message m where m.conversation_id = c.id), '[]'::jsonb))
    from app.ai_conversation c where c.id = p_id);
end $$;

create or replace function public.api_delete_conversation(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from app.ai_conversation c where c.id = p_id and c.user_id = (select auth.uid());
$$;

-- service-only (edge function after verifying the caller's JWT)
create or replace function public.svc_ai_gate(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', exists (select 1 from app.profile p where p.user_id = p_user and p.status = 'active'),
    'can_ai', exists (select 1 from app.user_role r join app.profile p on p.user_id = r.user_id
                      where r.user_id = p_user and p.status = 'active'
                        and r.role in ('executive_viewer','report_editor','data_steward','approver')),
    'used_today', (select count(*) from app.ai_message m where m.user_id = p_user and m.role = 'user'
                   and m.created_at > date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh'));
$$;

create or replace function public.svc_ai_history(p_user uuid, p_conv uuid, p_limit int default 40) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content) order by m.id), '[]'::jsonb)
  from (select x.* from app.ai_message x join app.ai_conversation c on c.id = x.conversation_id
        where x.conversation_id = p_conv and c.user_id = p_user order by x.id desc limit p_limit) m;
$$;

create or replace function public.svc_ai_append(p_user uuid, p_conv uuid, p_title text, p_scope jsonb, p_question text, p_answer text, p_meta jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_conv uuid := p_conv;
begin
  if v_conv is not null and not exists (select 1 from app.ai_conversation c where c.id = v_conv and c.user_id = p_user) then
    raise exception 'conversation not owned';
  end if;
  if v_conv is null then
    insert into app.ai_conversation(user_id, title, scope) values (p_user, left(coalesce(nullif(btrim(p_title), ''), 'محادثة جديدة'), 80), p_scope)
    returning id into v_conv;
  else
    update app.ai_conversation c set updated_at = now(), scope = coalesce(p_scope, c.scope) where c.id = v_conv;
  end if;
  insert into app.ai_message(conversation_id, user_id, role, content) values (v_conv, p_user, 'user', left(p_question, 4000));
  insert into app.ai_message(conversation_id, user_id, role, content, meta) values (v_conv, p_user, 'assistant', left(p_answer, 20000), p_meta);
  insert into audit.event(actor, actor_email, action, entity, entity_id, payload, hash)
  values (p_user, (select p.email from app.profile p where p.user_id = p_user), 'ai.chat', 'ai_conversation', v_conv::text,
          jsonb_build_object('model', p_meta ->> 'model', 'scope', p_scope ->> 'type'), 'pending');
  return v_conv;
end $$;

create or replace function public.svc_ai_log(p_user uuid, p_action text, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into audit.event(actor, actor_email, action, entity, entity_id, payload, hash)
  values (p_user, (select p.email from app.profile p where p.user_id = p_user), p_action, 'ai', null, p_payload, 'pending');
$$;

revoke all on function public.api_conversations(), public.api_conversation(uuid), public.api_delete_conversation(uuid) from public, anon;
grant execute on function public.api_conversations(), public.api_conversation(uuid), public.api_delete_conversation(uuid) to authenticated;
revoke all on function public.svc_ai_gate(uuid), public.svc_ai_history(uuid, uuid, int),
  public.svc_ai_append(uuid, uuid, text, jsonb, text, text, jsonb), public.svc_ai_log(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.svc_ai_gate(uuid), public.svc_ai_history(uuid, uuid, int),
  public.svc_ai_append(uuid, uuid, text, jsonb, text, text, jsonb), public.svc_ai_log(uuid, text, jsonb) to service_role;

-- synthetic flexible dataset (clearly labelled; deletable from the admin page)
do $$
declare v_id uuid;
begin
  perform setseed(0.7);
  insert into app.dataset(name, description, source_file, status, is_synthetic, columns, row_count, attested_aggregate, review_note)
  values ('زيارات الطوارئ حسب الفئة العمرية (تجريبية)',
          'بيانات مُصطنعة للعرض: عدد زيارات الطوارئ ومتوسط الانتظار شهرياً لكل منشأة وفئة عمرية.',
          'synthetic_er_visits.xlsx', 'published', true, '[]'::jsonb, 0, true, 'بيانات مُصطنعة للتطوير والعرض فقط')
  returning id into v_id;

  insert into app.dataset_row(dataset_id, row_no, data)
  select v_id, row_number() over (order by m.p, o.code, a.ord)::int,
         jsonb_build_object(
           'الشهر', to_char(m.p, 'YYYY-MM'),
           'المنشأة', o.name_ar,
           'الفئة العمرية', a.label,
           'عدد الزيارات', round((300 + random() * 900) * a.w * (1 + 0.15 * sin(extract(month from m.p)::numeric)))::text,
           'متوسط الانتظار (دقيقة)', round((25 + random() * 40 + a.ord * 3)::numeric, 1)::text)
  from generate_series(date '2025-12-01', date '2026-11-01', interval '1 month') as m(p)
  cross join (select code, name_ar from app.org_unit where unit_type = 'hospital') o
  cross join (values (1, 'أقل من 15', 0.8), (2, '15–44', 1.3), (3, '45–64', 1.0), (4, '65 فأكثر', 0.7)) as a(ord, label, w);

  update app.dataset d set row_count = (select count(*) from app.dataset_row r where r.dataset_id = v_id),
    columns = '[{"name":"الشهر","type":"date"},{"name":"المنشأة","type":"category"},{"name":"الفئة العمرية","type":"category"},{"name":"عدد الزيارات","type":"number"},{"name":"متوسط الانتظار (دقيقة)","type":"number"}]'::jsonb
  where d.id = v_id;
end $$;