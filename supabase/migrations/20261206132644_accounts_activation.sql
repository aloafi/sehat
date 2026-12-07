alter table app.profile add column if not exists status text not null default 'pending' check (status in ('pending','active','disabled'));
alter table app.profile add column if not exists activated_by uuid;
alter table app.profile add column if not exists activated_at timestamptz;
update app.profile p set status = 'active', activated_at = now()
where exists (select 1 from app.user_role r where r.user_id = p.user_id);

create table if not exists app.setting (key text primary key, value text not null);
alter table app.setting enable row level security;
insert into app.setting(key, value) values ('admin_email', 'gest123pi@gmail.com') on conflict (key) do update set value = excluded.value;

create or replace function private.has_any_role(p_roles app.role_name[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app.user_role r
    join app.profile p on p.user_id = r.user_id
    where r.user_id = (select auth.uid()) and p.status = 'active' and r.role = any(p_roles));
$$;

create or replace function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_admin boolean;
begin
  v_admin := lower(new.email) = lower((select s.value from app.setting s where s.key = 'admin_email'));
  insert into app.profile(user_id, email, full_name, status, activated_at)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name',
          case when v_admin then 'active' else 'pending' end,
          case when v_admin then now() end)
  on conflict (user_id) do nothing;
  if v_admin then
    insert into app.user_role(user_id, role)
    select new.id, x from unnest(array['platform_admin','executive_viewer','report_editor','approver','auditor']::app.role_name[]) x
    on conflict do nothing;
  end if;
  insert into audit.event(actor, actor_email, action, entity, entity_id, payload, hash)
  values (new.id, new.email, 'user.signup', 'user', new.id::text,
          jsonb_build_object('designated_admin', v_admin, 'status', case when v_admin then 'active' else 'pending' end), 'pending');
  return new;
end $$;

create or replace function public.api_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'email', p.email,
    'full_name', p.full_name,
    'status', coalesce(p.status, 'pending'),
    'roles', case when p.status = 'active'
                  then coalesce((select jsonb_agg(r.role order by r.role) from app.user_role r where r.user_id = p.user_id), '[]'::jsonb)
                  else '[]'::jsonb end)
  from (select (select auth.uid()) as uid) u
  left join app.profile p on p.user_id = u.uid;
$$;

create or replace function public.api_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'email', p.email, 'name', p.full_name,
      'created_at', p.created_at, 'status', p.status, 'activated_at', p.activated_at,
      'roles', coalesce((select jsonb_agg(r.role order by r.role) from app.user_role r where r.user_id = p.user_id), '[]'::jsonb))
    order by case p.status when 'pending' then 0 when 'active' then 1 else 2 end, p.created_at)
    from app.profile p), '[]'::jsonb);
end $$;

create or replace function public.api_activate_user(p_user uuid, p_roles text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_roles app.role_name[];
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  if p_roles is null or cardinality(p_roles) = 0 then raise exception 'اختاري صلاحية واحدة على الأقل'; end if;
  v_roles := p_roles::app.role_name[];
  if not exists (select 1 from app.profile p where p.user_id = p_user) then raise exception 'المستخدم غير موجود'; end if;
  update app.profile p set status = 'active', activated_by = (select auth.uid()), activated_at = now() where p.user_id = p_user;
  delete from app.user_role r where r.user_id = p_user and not (r.role = any(v_roles))
    and not (r.user_id = (select auth.uid()) and r.role = 'platform_admin');
  insert into app.user_role(user_id, role, granted_by) select p_user, x, (select auth.uid()) from unnest(v_roles) x
  on conflict (user_id, role) do nothing;
  perform private.log('user.activated', 'user', p_user::text, jsonb_build_object('roles', to_jsonb(p_roles)));
  return public.api_users();
end $$;

create or replace function public.api_set_user_status(p_user uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  if p_status not in ('active','disabled') then raise exception 'حالة غير صالحة'; end if;
  if p_user = (select auth.uid()) then raise exception 'لا يمكنك تغيير حالة حسابك'; end if;
  if p_status = 'active' and not exists (select 1 from app.user_role r where r.user_id = p_user) then
    raise exception 'حدّدي صلاحيات المستخدم عند تفعيله';
  end if;
  update app.profile p set status = p_status where p.user_id = p_user;
  perform private.log(case when p_status = 'active' then 'user.enabled' else 'user.disabled' end, 'user', p_user::text, null);
  return public.api_users();
end $$;

create or replace function public.api_set_role(p_user uuid, p_role text, p_grant boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_role app.role_name;
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  v_role := p_role::app.role_name;
  if not exists (select 1 from app.profile p where p.user_id = p_user) then raise exception 'المستخدم غير موجود'; end if;
  if p_grant then
    insert into app.user_role(user_id, role, granted_by) values (p_user, v_role, (select auth.uid()))
    on conflict (user_id, role) do nothing;
  else
    if v_role = 'platform_admin' and p_user = (select auth.uid()) then
      raise exception 'لا يمكنك سحب صلاحية الأدمن من حسابك';
    end if;
    delete from app.user_role r where r.user_id = p_user and r.role = v_role;
  end if;
  perform private.log(case when p_grant then 'role.granted' else 'role.revoked' end, 'user', p_user::text, jsonb_build_object('role', p_role));
  return public.api_users();
end $$;

revoke all on function public.api_activate_user(uuid, text[]), public.api_set_user_status(uuid, text) from public, anon;
grant execute on function public.api_activate_user(uuid, text[]), public.api_set_user_status(uuid, text) to authenticated;