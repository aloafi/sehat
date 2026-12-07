-- ===== permission helpers =====
create or replace function private.has_any_role(p_roles app.role_name[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.user_role r where r.user_id = (select auth.uid()) and r.role = any(p_roles));
$$;

create or replace function private.require_any(p_roles app.role_name[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'يلزم تسجيل الدخول' using errcode = '28000';
  end if;
  if not private.has_any_role(p_roles) then
    raise exception 'ليست لديك صلاحية لهذا الإجراء' using errcode = '42501';
  end if;
end $$;

create or replace function private.log(p_action text, p_entity text, p_entity_id text, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into audit.event(actor, actor_email, action, entity, entity_id, payload, hash)
  values ((select auth.uid()),
          (select p.email from app.profile p where p.user_id = (select auth.uid())),
          p_action, p_entity, p_entity_id, p_payload, 'pending');
$$;

create or replace function private.try_num(p jsonb) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) = 'number' then return (p #>> '{}')::numeric; end if;
  if jsonb_typeof(p) = 'string' then
    if btrim(p #>> '{}') = '' then return null; end if;
    return replace(btrim(p #>> '{}'), ',', '')::numeric;
  end if;
  return null;
exception when others then
  return null;
end $$;

-- ===== new user bootstrap =====
create or replace function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_first boolean;
begin
  insert into app.profile(user_id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name')
  on conflict (user_id) do nothing;

  v_first := not exists (select 1 from app.user_role r where r.role = 'platform_admin');
  if v_first then
    insert into app.user_role(user_id, role)
    select new.id, x from unnest(array['platform_admin','executive_viewer','report_editor','approver','auditor']::app.role_name[]) x;
  end if;

  insert into audit.event(actor, actor_email, action, entity, entity_id, payload, hash)
  values (new.id, new.email, 'user.signup', 'user', new.id::text,
          jsonb_build_object('bootstrap_admin', v_first), 'pending');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.on_new_user();

-- ===== API (public schema = api surface; all security definer with explicit checks) =====
create or replace function public.api_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'email', (select p.email from app.profile p where p.user_id = (select auth.uid())),
    'full_name', (select p.full_name from app.profile p where p.user_id = (select auth.uid())),
    'roles', coalesce((select jsonb_agg(r.role order by r.role) from app.user_role r where r.user_id = (select auth.uid())), '[]'::jsonb));
$$;

create or replace function public.api_orgs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver','platform_admin','auditor']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object('code', o.code, 'name', o.name_ar, 'type', o.unit_type,
                    'parent', o.parent_code, 'region', o.region_ar) order by o.unit_type, o.code)
                   from app.org_unit o where o.is_current), '[]'::jsonb);
end $$;

create or replace function public.api_kpis() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver','platform_admin','auditor']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'code', k.code, 'name', k.name_ar, 'description', k.description_ar, 'category', k.category_ar,
      'unit', k.unit, 'additivity', k.additivity, 'direction', k.direction, 'target', k.target,
      'decimals', k.decimals, 'numerator', k.numerator_ar, 'denominator', k.denominator_ar,
      'owner', k.owner_ar, 'version', k.version) order by k.category_ar, k.code)
    from app.kpi_definition k where k.is_active), '[]'::jsonb);
end $$;

create or replace function public.api_kpi_values(p_from date, p_to date, p_org text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver']::app.role_name[]);
  with scope as (
    select o.id from app.org_unit o
    where o.unit_type = 'hospital' and (p_org is null or o.code = p_org or o.parent_code = p_org)
  ), agg as (
    select k.code, k.additivity, k.scale, f.period,
           sum(f.numerator) as num, sum(f.denominator) as den, sum(f.value) as val,
           count(*) as n, bool_or(f.is_synthetic) as syn
    from app.fact_kpi f
    join app.kpi_definition k on k.id = f.kpi_id
    where f.is_published and f.org_unit_id in (select s.id from scope s)
      and f.period between date_trunc('month', p_from)::date and p_to
    group by k.code, k.additivity, k.scale, f.period
  ), calc as (
    select a.code, a.period, a.n, a.syn,
      case a.additivity
        when 'ratio' then case when a.den > 0 then a.num / a.den * a.scale end
        when 'non_additive' then case when a.n = 1 then a.val end
        else a.val end as value,
      case a.additivity
        when 'ratio' then coalesce(a.den, 0) < 10
        when 'non_additive' then false
        else a.val > 0 and a.val < 10 end as suppressed,
      a.additivity
    from agg a
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'kpi', c.code, 'period', to_char(c.period, 'YYYY-MM'),
      'value', case when c.suppressed then null else round(c.value, 4) end,
      'suppressed', c.suppressed, 'synthetic', c.syn, 'units', c.n,
      'not_aggregable', (c.additivity = 'non_additive' and c.n > 1))
    order by c.code, c.period), '[]'::jsonb)
  into v from calc c;
  return v;
end $$;

create or replace function public.api_kpi_by_unit(p_period date, p_kpi text, p_org text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_any(array['executive_viewer','report_editor','data_steward','approver']::app.role_name[]);
  with agg as (
    select o.code as org_code, k.additivity, k.scale,
           sum(f.numerator) as num, sum(f.denominator) as den, sum(f.value) as val, bool_or(f.is_synthetic) as syn
    from app.fact_kpi f
    join app.kpi_definition k on k.id = f.kpi_id
    join app.org_unit o on o.id = f.org_unit_id
    where f.is_published and k.code = p_kpi and f.period = date_trunc('month', p_period)::date
      and (p_org is null or o.code = p_org or o.parent_code = p_org)
    group by o.code, k.additivity, k.scale
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'org', a.org_code,
      'name', (select c.name_ar from app.org_unit c where c.code = a.org_code and c.is_current),
      'parent', (select c.parent_code from app.org_unit c where c.code = a.org_code and c.is_current),
      'value', case
        when a.additivity = 'ratio' then case when coalesce(a.den, 0) >= 10 then round(a.num / a.den * a.scale, 4) end
        when a.additivity in ('additive','semi_additive') then case when not (a.val > 0 and a.val < 10) then a.val end
        else a.val end,
      'suppressed', case
        when a.additivity = 'ratio' then coalesce(a.den, 0) < 10
        when a.additivity in ('additive','semi_additive') then a.val > 0 and a.val < 10
        else false end,
      'synthetic', a.syn) order by a.org_code), '[]'::jsonb)
  into v from agg a;
  return v;
end $$;

-- ===== ingestion =====
create or replace function public.api_submit_batch(p_file_name text, p_rows jsonb, p_pii_client jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_batch uuid;
  v_count int;
  v_pii jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_err_count int := 0;
  rec record;
  v_kpi record;
  v_org_ok boolean;
  v_period date;
  v_num numeric; v_den numeric; v_val numeric;
  v_msgs text[];
  v_allowed text[] := array['kpi_code','org_code','period','numerator','denominator','value'];
  v_seen text[] := array[]::text[];
  v_key text;
begin
  perform private.require_any(array['report_editor','data_steward']::app.role_name[]);
  if p_file_name is null or length(p_file_name) = 0 or length(p_file_name) > 200 then
    raise exception 'اسم الملف غير صالح';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'صيغة الصفوف غير صالحة';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count = 0 or v_count > 5000 then
    raise exception 'عدد الصفوف يجب أن يكون بين 1 و5000';
  end if;

  -- server-side PII re-scan (defence in depth; client scan is not trusted)
  select coalesce(jsonb_agg(distinct x.finding), '[]'::jsonb) into v_pii
  from (
    select case
      when not (e.key = any(v_allowed)) then 'عمود غير متوقع: ' || left(e.key, 40)
      when jsonb_typeof(e.value) = 'string' and (e.value #>> '{}') ~ '(^|[^0-9])[12][0-9]{9}([^0-9]|$)' then 'نمط رقم هوية/إقامة'
      when jsonb_typeof(e.value) = 'string' and (e.value #>> '{}') ~ '(^|[^0-9])(\+?966|0)5[0-9]{8}([^0-9]|$)' then 'نمط رقم جوال'
      when jsonb_typeof(e.value) = 'string' and (e.value #>> '{}') ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' then 'نمط بريد إلكتروني'
      when jsonb_typeof(e.value) = 'string' and e.key in ('kpi_code','org_code') and length(e.value #>> '{}') > 40 then 'نص طويل غير متوقع'
    end as finding
    from jsonb_array_elements(p_rows) as rw(obj)
    cross join lateral jsonb_each(case when jsonb_typeof(rw.obj) = 'object' then rw.obj else '{}'::jsonb end) as e(key, value)
  ) x where x.finding is not null;

  if jsonb_array_length(v_pii) > 0 then
    insert into app.upload_batch(file_name, created_by, status, row_count, error_count, pii_client, pii_server, review_note)
    values (p_file_name, (select auth.uid()), 'rejected', v_count, v_count, p_pii_client, v_pii,
            'حُجزت تلقائياً: اشتباه بوجود بيانات شخصية أو أعمدة غير مسموحة. لم تُخزَّن أي صفوف.')
    returning id into v_batch;
    perform private.log('batch.quarantined', 'upload_batch', v_batch::text,
                        jsonb_build_object('file', p_file_name, 'rows', v_count, 'findings', v_pii));
    return jsonb_build_object('batch_id', v_batch, 'status', 'rejected', 'quarantined', true, 'findings', v_pii, 'errors', '[]'::jsonb);
  end if;

  insert into app.upload_batch(file_name, created_by, status, row_count, pii_client, pii_server)
  values (p_file_name, (select auth.uid()), 'submitted', v_count, p_pii_client, '[]'::jsonb)
  returning id into v_batch;

  for rec in select t.obj, t.rn::int as rn from jsonb_array_elements(p_rows) with ordinality as t(obj, rn) loop
    v_msgs := array[]::text[];
    select k.code, k.unit, k.additivity into v_kpi from app.kpi_definition k
      where k.code = upper(btrim(rec.obj ->> 'kpi_code')) and k.is_active;
    if not found then v_msgs := v_msgs || 'رمز المؤشر غير معروف'; end if;

    v_org_ok := exists (select 1 from app.org_unit o where o.code = upper(btrim(rec.obj ->> 'org_code')) and o.is_current and o.unit_type = 'hospital');
    if not v_org_ok then v_msgs := v_msgs || 'رمز المنشأة غير معروف'; end if;

    v_period := null;
    if coalesce(rec.obj ->> 'period', '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
      v_period := to_date(rec.obj ->> 'period' || '-01', 'YYYY-MM-DD');
      if v_period > date_trunc('month', now())::date then v_msgs := v_msgs || 'الفترة في المستقبل'; end if;
    else
      v_msgs := v_msgs || 'الفترة يجب أن تكون بصيغة YYYY-MM';
    end if;

    v_num := private.try_num(rec.obj -> 'numerator');
    v_den := private.try_num(rec.obj -> 'denominator');
    v_val := private.try_num(rec.obj -> 'value');

    if v_kpi.code is not null then
      if v_kpi.additivity = 'ratio' then
        if v_num is null or v_den is null then v_msgs := v_msgs || 'البسط والمقام مطلوبان لهذا المؤشر';
        elsif v_num < 0 or v_den <= 0 then v_msgs := v_msgs || 'البسط يجب ألا يكون سالباً والمقام أكبر من صفر';
        elsif v_kpi.unit = 'percent' and v_num > v_den then v_msgs := v_msgs || 'البسط أكبر من المقام';
        end if;
        v_val := null;
      else
        if v_val is null then v_msgs := v_msgs || 'القيمة مطلوبة لهذا المؤشر';
        elsif v_val < 0 then v_msgs := v_msgs || 'القيمة سالبة';
        elsif v_kpi.unit in ('percent','score') and v_val > 100 then v_msgs := v_msgs || 'القيمة أكبر من 100';
        end if;
        v_num := null; v_den := null;
      end if;
    end if;

    v_key := upper(btrim(coalesce(rec.obj ->> 'kpi_code',''))) || '|' || upper(btrim(coalesce(rec.obj ->> 'org_code',''))) || '|' || coalesce(rec.obj ->> 'period','');
    if v_key = any(v_seen) then v_msgs := v_msgs || 'صف مكرر لنفس المؤشر والمنشأة والفترة'; end if;
    v_seen := v_seen || v_key;

    if array_length(v_msgs, 1) is null then
      insert into app.staged_row(batch_id, row_no, kpi_code, org_code, period, numerator, denominator, value)
      values (v_batch, rec.rn, v_kpi.code, upper(btrim(rec.obj ->> 'org_code')), v_period, v_num, v_den, v_val);
    else
      v_err_count := v_err_count + 1;
      if jsonb_array_length(v_errors) < 100 then
        v_errors := v_errors || jsonb_build_object('row', rec.rn, 'messages', to_jsonb(v_msgs));
      end if;
    end if;
  end loop;

  if v_err_count > 0 then
    delete from app.staged_row s where s.batch_id = v_batch;
    update app.upload_batch b set status = 'rejected', error_count = v_err_count, errors = v_errors,
      review_note = 'رُفضت تلقائياً: أخطاء في التحقق من البيانات' where b.id = v_batch;
    perform private.log('batch.validation_failed', 'upload_batch', v_batch::text,
                        jsonb_build_object('file', p_file_name, 'rows', v_count, 'errors', v_err_count));
    return jsonb_build_object('batch_id', v_batch, 'status', 'rejected', 'quarantined', false, 'errors', v_errors, 'error_count', v_err_count);
  end if;

  perform private.log('batch.submitted', 'upload_batch', v_batch::text, jsonb_build_object('file', p_file_name, 'rows', v_count));
  return jsonb_build_object('batch_id', v_batch, 'status', 'submitted', 'quarantined', false, 'errors', '[]'::jsonb, 'error_count', 0);
end $$;

create or replace function public.api_batches() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_is_approver boolean;
begin
  perform private.require_any(array['report_editor','data_steward','approver','platform_admin','auditor']::app.role_name[]);
  v_is_approver := private.has_any_role(array['approver']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'file', b.file_name, 'status', b.status, 'rows', b.row_count, 'errors', b.error_count,
      'created_at', b.created_at, 'created_by', coalesce(pc.email, 'النظام'),
      'reviewed_by', pr.email, 'reviewed_at', b.reviewed_at, 'note', b.review_note,
      'synthetic', b.is_synthetic, 'pii', b.pii_server, 'error_list', b.errors,
      'mine', b.created_by = (select auth.uid()),
      'can_review', v_is_approver and b.status = 'submitted' and b.created_by is distinct from (select auth.uid()))
    order by b.created_at desc)
    from app.upload_batch b
    left join app.profile pc on pc.user_id = b.created_by
    left join app.profile pr on pr.user_id = b.reviewed_by), '[]'::jsonb);
end $$;

create or replace function public.api_batch_rows(p_batch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['report_editor','data_steward','approver','auditor']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object('row', s.row_no, 'kpi', s.kpi_code, 'org', s.org_code,
      'period', to_char(s.period, 'YYYY-MM'), 'numerator', s.numerator, 'denominator', s.denominator, 'value', s.value)
      order by s.row_no)
    from (select * from app.staged_row x where x.batch_id = p_batch order by x.row_no limit 300) s), '[]'::jsonb);
end $$;

create or replace function public.api_review_batch(p_batch uuid, p_decision text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b record;
  v_superseded int := 0;
  v_published int := 0;
begin
  perform private.require_any(array['approver']::app.role_name[]);
  if p_decision not in ('approve','reject') then raise exception 'قرار غير صالح'; end if;
  select * into b from app.upload_batch x where x.id = p_batch for update;
  if not found then raise exception 'الدفعة غير موجودة'; end if;
  if b.status <> 'submitted' then raise exception 'الدفعة ليست بانتظار الاعتماد'; end if;
  if b.created_by = (select auth.uid()) then
    raise exception 'لا يمكن اعتماد دفعة رفعتِها بنفسك (مبدأ فصل المهام)';
  end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then
    raise exception 'سبب الرفض مطلوب';
  end if;

  if p_decision = 'reject' then
    update app.upload_batch x set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(p_note, 1000)
    where x.id = p_batch;
    perform private.log('batch.rejected', 'upload_batch', p_batch::text, jsonb_build_object('note', left(p_note, 1000)));
    return jsonb_build_object('status', 'rejected');
  end if;

  update app.fact_kpi f set is_published = false
  from app.staged_row s, app.kpi_definition k, app.org_unit o
  where s.batch_id = p_batch and k.code = s.kpi_code and o.code = s.org_code
    and f.kpi_id = k.id and f.org_unit_id = o.id and f.period = s.period and f.is_published;
  get diagnostics v_superseded = row_count;

  insert into app.fact_kpi(kpi_id, org_unit_id, period, numerator, denominator, value, batch_id, is_published, is_synthetic)
  select k.id, o.id, s.period, s.numerator, s.denominator,
         case when k.additivity = 'ratio' then s.numerator / s.denominator * k.scale else s.value end,
         p_batch, true, b.is_synthetic
  from app.staged_row s
  join app.kpi_definition k on k.code = s.kpi_code
  join app.org_unit o on o.code = s.org_code and o.is_current
  where s.batch_id = p_batch;
  get diagnostics v_published = row_count;

  update app.upload_batch x set status = 'published', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(p_note, 1000)
  where x.id = p_batch;
  perform private.log('batch.published', 'upload_batch', p_batch::text,
                      jsonb_build_object('published', v_published, 'superseded', v_superseded, 'note', left(p_note, 1000)));
  return jsonb_build_object('status', 'published', 'published', v_published, 'superseded', v_superseded);
end $$;

-- ===== audit =====
create or replace function public.api_audit(p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['auditor','platform_admin']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'actor', e.actor_email, 'action', e.action,
      'entity', e.entity, 'entity_id', e.entity_id, 'payload', e.payload, 'hash', e.hash) order by e.id desc)
    from (select * from audit.event x order by x.id desc limit least(greatest(p_limit, 1), 1000)) e), '[]'::jsonb);
end $$;

create or replace function public.api_audit_verify() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record; v_prev text := 'GENESIS'; v_n int := 0;
begin
  perform private.require_any(array['auditor','platform_admin']::app.role_name[]);
  for r in select * from audit.event e order by e.id loop
    if r.prev_hash is distinct from v_prev
       or r.hash is distinct from private.audit_hash(r.prev_hash, r.at, r.actor, r.action, r.entity, r.entity_id, r.payload) then
      return jsonb_build_object('ok', false, 'broken_at', r.id, 'checked', v_n);
    end if;
    v_prev := r.hash; v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'checked', v_n, 'head', v_prev);
end $$;

-- ===== admin =====
create or replace function public.api_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any(array['platform_admin']::app.role_name[]);
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'email', p.email, 'name', p.full_name,
      'created_at', p.created_at,
      'roles', coalesce((select jsonb_agg(r.role order by r.role) from app.user_role r where r.user_id = p.user_id), '[]'::jsonb))
    order by p.created_at)
    from app.profile p), '[]'::jsonb);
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
    if v_role = 'platform_admin' and (select count(*) from app.user_role r where r.role = 'platform_admin') <= 1
       and exists (select 1 from app.user_role r where r.user_id = p_user and r.role = 'platform_admin') then
      raise exception 'لا يمكن إزالة آخر مسؤول للمنصة';
    end if;
    delete from app.user_role r where r.user_id = p_user and r.role = v_role;
  end if;
  perform private.log(case when p_grant then 'role.granted' else 'role.revoked' end, 'user', p_user::text,
                      jsonb_build_object('role', p_role));
  return public.api_users();
end $$;

-- lock down execute rights
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.api_me(), public.api_orgs(), public.api_kpis(), public.api_kpi_values(date, date, text),
  public.api_kpi_by_unit(date, text, text), public.api_submit_batch(text, jsonb, jsonb), public.api_batches(),
  public.api_batch_rows(uuid), public.api_review_batch(uuid, text, text), public.api_audit(int), public.api_audit_verify(),
  public.api_users(), public.api_set_role(uuid, text, boolean) from public, anon;
grant execute on function public.api_me(), public.api_orgs(), public.api_kpis(), public.api_kpi_values(date, date, text),
  public.api_kpi_by_unit(date, text, text), public.api_submit_batch(text, jsonb, jsonb), public.api_batches(),
  public.api_batch_rows(uuid), public.api_review_batch(uuid, text, text), public.api_audit(int), public.api_audit_verify(),
  public.api_users(), public.api_set_role(uuid, text, boolean) to authenticated;