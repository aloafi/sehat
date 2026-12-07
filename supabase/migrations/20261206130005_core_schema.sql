create schema if not exists app;
create schema if not exists private;
create schema if not exists audit;
revoke all on schema app, private, audit from public;
revoke all on schema app, private, audit from anon, authenticated;

create type app.role_name as enum ('executive_viewer','report_editor','data_steward','approver','platform_admin','auditor');
create type app.additivity as enum ('additive','semi_additive','ratio','non_additive');
create type app.batch_status as enum ('submitted','published','rejected');

create table app.profile (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);

create table app.user_role (
  user_id uuid not null references auth.users(id) on delete cascade,
  role app.role_name not null,
  granted_by uuid,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table app.org_unit (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name_ar text not null,
  unit_type text not null check (unit_type in ('cluster','hospital')),
  parent_code text,
  region_ar text,
  valid_from date not null default date '2020-01-01',
  valid_to date,
  is_current boolean not null default true
);
create unique index org_unit_current_code on app.org_unit(code) where is_current;

create table app.kpi_definition (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_ar text not null,
  description_ar text,
  category_ar text,
  unit text not null check (unit in ('percent','count','days','minutes','per_1000','score')),
  additivity app.additivity not null,
  direction text not null check (direction in ('higher_better','lower_better')),
  scale numeric not null default 1,
  target numeric,
  decimals int not null default 1,
  numerator_ar text,
  denominator_ar text,
  owner_ar text,
  version int not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table app.upload_batch (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  status app.batch_status not null default 'submitted',
  row_count int not null default 0,
  error_count int not null default 0,
  pii_client jsonb,
  pii_server jsonb,
  errors jsonb,
  is_synthetic boolean not null default false,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  constraint sod_creator_not_reviewer check (reviewed_by is null or created_by is null or reviewed_by <> created_by)
);

create table app.staged_row (
  batch_id uuid not null references app.upload_batch(id) on delete cascade,
  row_no int not null,
  kpi_code text not null,
  org_code text not null,
  period date not null,
  numerator numeric,
  denominator numeric,
  value numeric,
  primary key (batch_id, row_no)
);

create table app.fact_kpi (
  id bigint generated always as identity primary key,
  kpi_id uuid not null references app.kpi_definition(id),
  org_unit_id uuid not null references app.org_unit(id),
  period date not null check (period = date_trunc('month', period)::date),
  numerator numeric,
  denominator numeric,
  value numeric,
  batch_id uuid not null references app.upload_batch(id),
  is_published boolean not null default false,
  is_synthetic boolean not null default false
);
create index fact_kpi_lookup on app.fact_kpi(kpi_id, period, org_unit_id) where is_published;
create unique index fact_kpi_one_published on app.fact_kpi(kpi_id, org_unit_id, period) where is_published;
create index fact_kpi_batch on app.fact_kpi(batch_id);
create index upload_batch_created_by on app.upload_batch(created_by);
create index upload_batch_reviewed_by on app.upload_batch(reviewed_by);

create table audit.event (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_email text,
  action text not null,
  entity text,
  entity_id text,
  payload jsonb,
  prev_hash text,
  hash text not null
);

alter table app.profile enable row level security;
alter table app.user_role enable row level security;
alter table app.org_unit enable row level security;
alter table app.kpi_definition enable row level security;
alter table app.upload_batch enable row level security;
alter table app.staged_row enable row level security;
alter table app.fact_kpi enable row level security;
alter table audit.event enable row level security;

-- audit hash chain
create or replace function private.audit_hash(p_prev text, p_at timestamptz, p_actor uuid, p_action text, p_entity text, p_entity_id text, p_payload jsonb)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(
    p_prev || '|' || to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' ||
    coalesce(p_actor::text, '') || '|' || p_action || '|' || coalesce(p_entity, '') || '|' ||
    coalesce(p_entity_id, '') || '|' || coalesce(p_payload::text, ''), 'UTF8')), 'hex');
$$;

create or replace function private.audit_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev text;
begin
  perform pg_advisory_xact_lock(4242001);
  select e.hash into v_prev from audit.event e order by e.id desc limit 1;
  new.prev_hash := coalesce(v_prev, 'GENESIS');
  new.at := clock_timestamp();
  new.hash := private.audit_hash(new.prev_hash, new.at, new.actor, new.action, new.entity, new.entity_id, new.payload);
  return new;
end $$;

create trigger audit_chain before insert on audit.event for each row execute function private.audit_chain();

create or replace function private.audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'سجل التدقيق غير قابل للتعديل أو الحذف';
end $$;

create trigger audit_no_update before update or delete on audit.event for each row execute function private.audit_immutable();
create trigger audit_no_truncate before truncate on audit.event for each statement execute function private.audit_immutable();