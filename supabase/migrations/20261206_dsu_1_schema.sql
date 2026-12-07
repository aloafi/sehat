-- وحدة دعم اتخاذ القرار — 1/3: الجداول والصلاحيات والتدقيق
-- New objects only. Existing tables, roles and functions are untouched.
-- All tables live in the non-exposed `app` schema with the dsu_ prefix; access is only through public.dsu_api_* functions.

create table app.dsu_user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('ceo','dsu_admin','file_owner','data_steward','kpi_approver')),
  department text,
  created_at timestamptz not null default now(),
  created_by uuid,
  primary key (user_id, role)
);

create table app.dsu_settings (
  key text primary key,
  value numeric not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into app.dsu_settings(key, value) values
  ('esc_owner_days', 3), ('esc_vp_days', 7), ('esc_ceo_days', 14), ('yellow_gap', 0.10),
  ('reminder_days_before', 2), ('upload_reminder_day', 5), ('max_active_files_hint', 12);

create table app.dsu_counters (name text primary key, value int not null default 0);
insert into app.dsu_counters values ('decision', 0);

create table app.dsu_critical_files (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(code) between 1 and 20),
  title text not null check (length(title) between 1 and 200),
  owner_user_id uuid not null references auth.users(id),
  vp_user_id uuid references auth.users(id),
  status text not null default 'green' check (status in ('green','yellow','red')),
  next_action text check (length(next_action) <= 500),
  next_action_due date,
  blocker text check (length(blocker) <= 500),
  ceo_decision_needed text check (length(ceo_decision_needed) <= 1000),
  last_decision_trace text,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table app.dsu_file_updates (
  id bigint generated always as identity primary key,
  file_id uuid not null references app.dsu_critical_files(id) on delete cascade,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  changes jsonb not null
);
create index on app.dsu_file_updates(changed_at desc);

create table app.dsu_decisions (
  id uuid primary key default gen_random_uuid(),
  seq int not null unique,
  number text not null unique,
  file_id uuid references app.dsu_critical_files(id) on delete set null,
  date date not null,
  type text not null check (type in ('approve','direct','info','reject')),
  text text not null check (length(text) between 1 and 2000),
  assignee_user_id uuid references auth.users(id),
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','closed')),
  decided_by uuid,
  closed_at timestamptz,
  close_note text,
  evidence_url text,
  prev_file jsonb,
  imported boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table app.dsu_tasks (
  id uuid primary key default gen_random_uuid(),
  file_id uuid references app.dsu_critical_files(id) on delete set null,
  decision_id uuid references app.dsu_decisions(id) on delete cascade,
  title text not null check (length(title) between 1 and 500),
  owner_user_id uuid not null references auth.users(id),
  due_date date,
  status text not null default 'new' check (status in ('new','in_progress','done')),
  evidence_note text,
  evidence_url text,
  created_by uuid,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  is_demo boolean not null default false
);

create table app.dsu_kpis (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(code) between 1 and 30),
  name text not null check (length(name) between 1 and 200),
  owner_department text not null,
  owner_user_id uuid references auth.users(id),
  unit text,
  direction text not null check (direction in ('higher','lower')),
  target numeric not null,
  frequency text not null default 'monthly',
  linked_objective text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table app.dsu_kpi_readings (
  id uuid primary key default gen_random_uuid(),
  kpi_id uuid not null references app.dsu_kpis(id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  value numeric not null,
  approval_status text not null default 'draft' check (approval_status in ('draft','approved','rejected')),
  reject_reason text,
  entered_by uuid,
  approved_by uuid,
  entered_at timestamptz not null default now(),
  approved_at timestamptz,
  upload_id uuid,
  is_demo boolean not null default false
);
create index on app.dsu_kpi_readings(kpi_id, period);

create table app.dsu_uploads (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid not null,
  uploaded_at timestamptz not null default now(),
  file_name text not null,
  department text,
  accepted int not null default 0,
  rejected int not null default 0,
  reasons jsonb not null default '[]'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','published')),
  published_by uuid,
  published_at timestamptz,
  publish_result jsonb
);

create table app.dsu_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  entity text not null,
  entity_id text,
  action text not null,
  old_value jsonb,
  new_value jsonb
);

create table app.dsu_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on app.dsu_notifications(user_id, created_at desc);

-- Deny direct access; only SECURITY DEFINER functions below can read or write.
do $$ declare t text; begin
  foreach t in array array['dsu_user_roles','dsu_settings','dsu_counters','dsu_critical_files','dsu_file_updates','dsu_decisions','dsu_tasks','dsu_kpis','dsu_kpi_readings','dsu_uploads','dsu_audit_log','dsu_notifications'] loop
    execute format('alter table app.%I enable row level security', t);
    execute format('revoke all on app.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------- helpers ----------
create function private.dsu_today() returns date language sql stable set search_path to '' as
$$ select (now() at time zone 'Asia/Riyadh')::date $$;

create function private.dsu_setting(p_key text) returns numeric language sql stable security definer set search_path to '' as
$$ select value from app.dsu_settings where key = p_key $$;

/** Active site account that holds at least one of the module roles. */
create function private.dsu_has(p_roles text[]) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from app.dsu_user_roles r join app.profile p on p.user_id = r.user_id
                 where r.user_id = (select auth.uid()) and p.status = 'active' and r.role = any(p_roles));
$$;

create function private.dsu_require(p_roles text[]) returns void language plpgsql stable security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null then raise exception 'يلزم تسجيل الدخول' using errcode = '28000'; end if;
  if not private.dsu_has(p_roles) then raise exception 'ليست لديك صلاحية لهذا الإجراء في وحدة دعم القرار' using errcode = '42501'; end if;
end $$;

create function private.dsu_name(p_user uuid) returns text language sql stable security definer set search_path to '' as
$$ select coalesce(nullif(full_name, ''), email) from app.profile where user_id = p_user $$;

create function private.dsu_notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_key text)
returns void language sql security definer set search_path to '' as $$
  insert into app.dsu_notifications(user_id, kind, title, body, link, dedupe_key)
  select p_user, p_kind, p_title, p_body, p_link, p_key where p_user is not null
  on conflict (dedupe_key) do nothing;
$$;

-- ---------- audit: who, when, old value, new value ----------
create function private.dsu_audit() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into app.dsu_audit_log(actor, entity, entity_id, action, old_value, new_value)
  values ((select auth.uid()), tg_table_name,
          coalesce(case when tg_op = 'DELETE' then to_jsonb(old) ->> 'id' else to_jsonb(new) ->> 'id' end,
                   case when tg_op = 'DELETE' then to_jsonb(old) ->> 'user_id' else to_jsonb(new) ->> 'user_id' end,
                   case when tg_op = 'DELETE' then to_jsonb(old) ->> 'key' else to_jsonb(new) ->> 'key' end),
          lower(tg_op),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) - 'payload' end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) - 'payload' end);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['dsu_user_roles','dsu_settings','dsu_critical_files','dsu_decisions','dsu_tasks','dsu_kpis','dsu_kpi_readings','dsu_uploads'] loop
    execute format('create trigger dsu_audit after insert or update or delete on app.%I for each row execute function private.dsu_audit()', t);
  end loop;
end $$;

create function private.dsu_audit_immutable() returns trigger language plpgsql set search_path to '' as $$
begin raise exception 'سجل التدقيق لا يُعدَّل ولا يُحذف'; end $$;
create trigger dsu_audit_lock before update or delete on app.dsu_audit_log for each row execute function private.dsu_audit_immutable();

revoke all on function private.dsu_today(), private.dsu_setting(text), private.dsu_has(text[]), private.dsu_require(text[]),
  private.dsu_name(uuid), private.dsu_notify(uuid, text, text, text, text, text), private.dsu_audit(), private.dsu_audit_immutable()
  from public, anon, authenticated;
