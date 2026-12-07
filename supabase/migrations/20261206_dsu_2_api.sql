-- وحدة دعم اتخاذ القرار — 2/3: القواعد ودوال الخادم (كل دالة تفحص الدور بنفسها)

-- ---------- rules (mirrored in apps/web/lib/dsu/rules.ts, same tests) ----------
create function private.dsu_days_late(p_due date) returns int language sql stable set search_path to '' as
$$ select case when p_due is null then 0 else greatest(0, private.dsu_today() - p_due) end $$;

create function private.dsu_esc_level(p_days int) returns int language sql stable security definer set search_path to '' as $$
  select case when p_days >= private.dsu_setting('esc_ceo_days') then 3
              when p_days >= private.dsu_setting('esc_vp_days') then 2
              when p_days >= private.dsu_setting('esc_owner_days') then 1 else 0 end
$$;

create function private.dsu_kpi_status(p_direction text, p_target numeric, p_value numeric) returns text
language sql stable security definer set search_path to '' as $$
  select case when p_value is null then null else
    case when g <= 0 then 'green' when g < private.dsu_setting('yellow_gap') then 'yellow' else 'red' end end
  from (select case when p_target = 0 then (case when p_direction = 'higher' then p_target - p_value else p_value - p_target end)
                    when p_direction = 'higher' then (p_target - p_value) / abs(p_target)
                    else (p_value - p_target) / abs(p_target) end as g) s
$$;

-- ---------- who am I ----------
create function public.dsu_api_me() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'يلزم تسجيل الدخول' using errcode = '28000'; end if;
  return jsonb_build_object(
    'user_id', v_uid, 'name', private.dsu_name(v_uid), 'today', private.dsu_today(),
    'roles', coalesce((select jsonb_agg(distinct r.role) from app.dsu_user_roles r join app.profile p on p.user_id = r.user_id
                       where r.user_id = v_uid and p.status = 'active'), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(distinct r.department) from app.dsu_user_roles r where r.user_id = v_uid and r.department is not null), '[]'::jsonb),
    'site_admin', private.has_any_role(array['platform_admin']::app.role_name[]),
    'settings', (select jsonb_object_agg(key, value) from app.dsu_settings),
    'unread', (select count(*) from app.dsu_notifications n where n.user_id = v_uid and n.read_at is null));
end $$;

create function public.dsu_api_users() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not (private.dsu_has(array['ceo','dsu_admin']) or private.has_any_role(array['platform_admin']::app.role_name[])) then
    raise exception 'ليست لديك صلاحية لهذا الإجراء' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', coalesce(nullif(p.full_name, ''), p.email), 'email', p.email,
      'roles', coalesce((select jsonb_agg(jsonb_build_object('role', r.role, 'department', r.department)) from app.dsu_user_roles r where r.user_id = p.user_id), '[]'::jsonb))
      order by coalesce(nullif(p.full_name, ''), p.email))
    from app.profile p where p.status = 'active'), '[]'::jsonb);
end $$;

-- ---------- CEO board ----------
create function private.dsu_files_json(p_where_owner uuid, p_all boolean) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'code', f.code, 'title', f.title, 'owner_user_id', f.owner_user_id, 'owner_name', private.dsu_name(f.owner_user_id),
    'vp_user_id', f.vp_user_id, 'vp_name', private.dsu_name(f.vp_user_id), 'status', f.status,
    'next_action', f.next_action, 'next_action_due', f.next_action_due, 'blocker', f.blocker,
    'ceo_decision_needed', f.ceo_decision_needed, 'last_decision_trace', f.last_decision_trace,
    'is_active', f.is_active, 'is_demo', f.is_demo, 'updated_at', f.updated_at, 'updated_by_name', private.dsu_name(f.updated_by))
    order by f.code), '[]'::jsonb)
  from app.dsu_critical_files f
  where (p_all or f.is_active) and (p_where_owner is null or f.owner_user_id = p_where_owner)
$$;

create function private.dsu_decisions_json(p_assignee uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'number', d.number, 'date', d.date, 'file_id', d.file_id, 'file_code', f.code, 'file_title', f.title,
    'type', d.type, 'text', d.text, 'assignee_user_id', d.assignee_user_id, 'assignee_name', private.dsu_name(d.assignee_user_id),
    'due_date', d.due_date, 'status', d.status, 'closed_at', d.closed_at, 'close_note', d.close_note, 'evidence_url', d.evidence_url,
    'created_at', d.created_at, 'decided_by_name', private.dsu_name(d.decided_by), 'imported', d.imported, 'is_demo', d.is_demo)
    order by d.seq desc), '[]'::jsonb)
  from app.dsu_decisions d left join app.dsu_critical_files f on f.id = d.file_id
  where p_assignee is null or d.assignee_user_id = p_assignee
$$;

/** Approved readings only — drafts never reach the CEO. */
create function private.dsu_kpis_json(p_ids uuid[], p_with_drafts boolean) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', k.id, 'code', k.code, 'name', k.name, 'owner_department', k.owner_department, 'owner_user_id', k.owner_user_id,
    'owner_name', private.dsu_name(k.owner_user_id), 'unit', k.unit, 'direction', k.direction, 'target', k.target,
    'frequency', k.frequency, 'linked_objective', k.linked_objective, 'is_demo', k.is_demo,
    'readings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'period', r.period, 'value', r.value, 'approved_at', r.approved_at) order by r.period)
       from (select distinct on (period) * from app.dsu_kpi_readings x where x.kpi_id = k.id and x.approval_status = 'approved'
             order by period, approved_at desc) r), '[]'::jsonb),
    'pending', case when p_with_drafts then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'period', r.period, 'value', r.value,
             'status', r.approval_status, 'reject_reason', r.reject_reason, 'entered_by', r.entered_by, 'entered_by_name', private.dsu_name(r.entered_by), 'entered_at', r.entered_at)
             order by r.entered_at desc)
       from app.dsu_kpi_readings r where r.kpi_id = k.id and r.approval_status in ('draft','rejected')), '[]'::jsonb) else '[]'::jsonb end)
    order by k.code), '[]'::jsonb)
  from app.dsu_kpis k where p_ids is null or k.id = any(p_ids)
$$;

create function public.dsu_api_board() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.dsu_require(array['ceo','dsu_admin']);
  return jsonb_build_object(
    'today', private.dsu_today(),
    'settings', (select jsonb_object_agg(key, value) from app.dsu_settings),
    'files', private.dsu_files_json(null, false),
    'decisions', private.dsu_decisions_json(null),
    'kpis', private.dsu_kpis_json(null, false),
    'changes', coalesce((select jsonb_agg(jsonb_build_object('file_code', f.code, 'file_title', f.title, 'by', private.dsu_name(u.changed_by),
        'at', u.changed_at, 'changes', u.changes) order by u.changed_at desc)
      from app.dsu_file_updates u join app.dsu_critical_files f on f.id = u.file_id
      where (u.changed_at at time zone 'Asia/Riyadh')::date >= private.dsu_today() - 1), '[]'::jsonb));
end $$;

-- ---------- CEO decision: one transaction, unique D-number ----------
create function public.dsu_api_decide(p_file uuid, p_type text, p_text text, p_assignee uuid, p_due date) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare f record; v_seq int; v_num text; v_id uuid; v_today date := private.dsu_today(); v_label text; v_task uuid;
begin
  perform private.dsu_require(array['ceo']);
  if p_type not in ('approve','direct','info','reject') then raise exception 'نوع قرار غير صالح'; end if;
  if p_text is null or btrim(p_text) = '' then raise exception 'نص القرار مطلوب'; end if;
  select * into f from app.dsu_critical_files where id = p_file for update;
  if not found then raise exception 'الملف غير موجود'; end if;
  if p_type <> 'reject' then
    if p_assignee is null or not exists (select 1 from app.profile where user_id = p_assignee and status = 'active') then raise exception 'المسند إليه غير صالح'; end if;
    if p_due is null then raise exception 'موعد التنفيذ مطلوب'; end if;
  end if;
  update app.dsu_counters set value = value + 1 where name = 'decision' returning value into v_seq;
  v_num := 'D-' || lpad(v_seq::text, 3, '0');
  v_label := case p_type when 'approve' then 'اعتماد' when 'direct' then 'توجيه' when 'info' then 'طلب معلومات إضافية' else 'رفض' end;
  insert into app.dsu_decisions(seq, number, file_id, date, type, text, assignee_user_id, due_date, status, decided_by, closed_at, prev_file)
  values (v_seq, v_num, f.id, v_today, p_type, btrim(p_text), coalesce(p_assignee, f.owner_user_id), p_due,
          case when p_type = 'reject' then 'closed' else 'open' end, (select auth.uid()), case when p_type = 'reject' then now() end,
          jsonb_build_object('ceo_decision_needed', f.ceo_decision_needed, 'next_action', f.next_action, 'next_action_due', f.next_action_due, 'last_decision_trace', f.last_decision_trace))
  returning id into v_id;
  if p_type <> 'reject' then
    insert into app.dsu_tasks(file_id, decision_id, title, owner_user_id, due_date, created_by)
    values (f.id, v_id, v_num || ': ' || left(btrim(p_text), 480), p_assignee, p_due, (select auth.uid())) returning id into v_task;
  end if;
  update app.dsu_critical_files set
    ceo_decision_needed = null,
    last_decision_trace = '✓ ' || v_label || ' — ' || v_num || ' — ' || to_char(v_today, 'YYYY-MM-DD'),
    next_action = case when p_type = 'info' then 'تقديم المعلومات المطلوبة للرئيس التنفيذي' else next_action end,
    next_action_due = case when p_type = 'info' then p_due else next_action_due end,
    updated_at = now(), updated_by = (select auth.uid())
  where id = f.id;
  insert into app.dsu_file_updates(file_id, changed_by, changes)
  values (f.id, (select auth.uid()), jsonb_build_object('decision', jsonb_build_object('old', f.ceo_decision_needed, 'new', v_label || ' ' || v_num)));
  perform private.dsu_notify(coalesce(p_assignee, f.owner_user_id), 'assigned', 'قرار جديد ' || v_num || ': ' || v_label,
    f.code || ' — ' || f.title || ' · ' || left(btrim(p_text), 200) || coalesce(' · الموعد ' || to_char(p_due, 'YYYY-MM-DD'), ''),
    '/decision-support/my', 'assign:' || v_id);
  return jsonb_build_object('id', v_id, 'number', v_num, 'task_id', v_task, 'undo_until', now() + interval '60 seconds');
end $$;

create function public.dsu_api_undo_decision(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare d record;
begin
  perform private.dsu_require(array['ceo']);
  select * into d from app.dsu_decisions where id = p_id for update;
  if not found then raise exception 'القرار غير موجود'; end if;
  if d.decided_by is distinct from (select auth.uid()) then raise exception 'يتراجع عن القرار من اتخذه فقط' using errcode = '42501'; end if;
  if d.created_at < now() - interval '60 seconds' then raise exception 'انتهت مهلة التراجع (60 ثانية)'; end if;
  update app.dsu_critical_files set
    ceo_decision_needed = d.prev_file ->> 'ceo_decision_needed', next_action = d.prev_file ->> 'next_action',
    next_action_due = (d.prev_file ->> 'next_action_due')::date, last_decision_trace = d.prev_file ->> 'last_decision_trace',
    updated_at = now(), updated_by = (select auth.uid())
  where id = d.file_id;
  delete from app.dsu_notifications where dedupe_key = 'assign:' || d.id;
  delete from app.dsu_decisions where id = d.id;  -- task goes with it; the number is never reused
  insert into app.dsu_audit_log(actor, entity, entity_id, action, old_value)
  values ((select auth.uid()), 'dsu_decisions', d.id::text, 'undo', to_jsonb(d));
  return jsonb_build_object('ok', true, 'number', d.number);
end $$;

-- ---------- staff: my files, tasks, KPIs ----------
create function public.dsu_api_my() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); v_kpis uuid[];
begin
  perform private.dsu_require(array['ceo','dsu_admin','file_owner','data_steward','kpi_approver']);
  select array_agg(k.id) into v_kpis from app.dsu_kpis k
  where private.dsu_has(array['dsu_admin'])
     or (k.owner_user_id = v_uid and private.dsu_has(array['kpi_approver']))
     or k.owner_department in (select r.department from app.dsu_user_roles r where r.user_id = v_uid and r.role = 'data_steward');
  return jsonb_build_object(
    'today', private.dsu_today(),
    'settings', (select jsonb_object_agg(key, value) from app.dsu_settings),
    'files', private.dsu_files_json(v_uid, false),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'due_date', t.due_date, 'status', t.status,
        'file_code', f.code, 'file_title', f.title, 'decision_number', d.number, 'decision_type', d.type,
        'evidence_note', t.evidence_note, 'evidence_url', t.evidence_url, 'closed_at', t.closed_at, 'created_at', t.created_at)
        order by (t.status = 'done'), t.due_date nulls last)
      from app.dsu_tasks t left join app.dsu_critical_files f on f.id = t.file_id left join app.dsu_decisions d on d.id = t.decision_id
      where t.owner_user_id = v_uid), '[]'::jsonb),
    'decisions', private.dsu_decisions_json(v_uid),
    'kpis', case when v_kpis is null then '[]'::jsonb else private.dsu_kpis_json(v_kpis, true) end,
    'uploads', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'file_name', u.file_name, 'department', u.department, 'uploaded_at', u.uploaded_at,
        'accepted', u.accepted, 'rejected', u.rejected, 'status', u.status) order by u.uploaded_at desc)
      from app.dsu_uploads u where u.uploaded_by = v_uid), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'link', n.link,
        'created_at', n.created_at, 'read', n.read_at is not null) order by n.created_at desc)
      from (select * from app.dsu_notifications where user_id = v_uid order by created_at desc limit 50) n), '[]'::jsonb));
end $$;

create function public.dsu_api_update_file(p_id uuid, p_patch jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare f record; k text; v_changes jsonb := '{}'::jsonb;
begin
  perform private.dsu_require(array['file_owner','dsu_admin']);
  select * into f from app.dsu_critical_files where id = p_id for update;
  if not found then raise exception 'الملف غير موجود'; end if;
  if f.owner_user_id <> (select auth.uid()) and not private.dsu_has(array['dsu_admin']) then
    raise exception 'يحدّث الملف مالكه فقط' using errcode = '42501';
  end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('status','next_action','next_action_due','blocker','ceo_decision_needed') then raise exception 'حقل غير مسموح: %', k; end if;
  end loop;
  if p_patch ? 'status' and p_patch ->> 'status' not in ('green','yellow','red') then raise exception 'حالة غير صالحة'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if (to_jsonb(f) -> k) is distinct from (case when p_patch -> k = '""'::jsonb then 'null'::jsonb else p_patch -> k end) then
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('old', to_jsonb(f) -> k, 'new', p_patch -> k));
    end if;
  end loop;
  if v_changes = '{}'::jsonb then return jsonb_build_object('ok', true, 'changed', 0); end if;
  update app.dsu_critical_files set
    status = coalesce(p_patch ->> 'status', status),
    next_action = case when p_patch ? 'next_action' then nullif(btrim(p_patch ->> 'next_action'), '') else next_action end,
    next_action_due = case when p_patch ? 'next_action_due' then nullif(p_patch ->> 'next_action_due', '')::date else next_action_due end,
    blocker = case when p_patch ? 'blocker' then nullif(btrim(p_patch ->> 'blocker'), '') else blocker end,
    ceo_decision_needed = case when p_patch ? 'ceo_decision_needed' then nullif(btrim(p_patch ->> 'ceo_decision_needed'), '') else ceo_decision_needed end,
    updated_at = now(), updated_by = (select auth.uid())
  where id = p_id;
  insert into app.dsu_file_updates(file_id, changed_by, changes) values (p_id, (select auth.uid()), v_changes);
  return jsonb_build_object('ok', true, 'changed', (select count(*) from jsonb_object_keys(v_changes)));
end $$;

create function public.dsu_api_task_status(p_id uuid, p_status text, p_note text, p_url text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t record;
begin
  perform private.dsu_require(array['file_owner','dsu_admin','data_steward','kpi_approver','ceo']);
  select * into t from app.dsu_tasks where id = p_id for update;
  if not found then raise exception 'المهمة غير موجودة'; end if;
  if t.owner_user_id <> (select auth.uid()) and not private.dsu_has(array['dsu_admin']) then raise exception 'يحدّث المهمة مالكها فقط' using errcode = '42501'; end if;
  if p_status not in ('new','in_progress','done') then raise exception 'حالة غير صالحة'; end if;
  if p_status = 'done' and coalesce(btrim(p_note), '') = '' and coalesce(btrim(p_url), '') = '' then raise exception 'الإغلاق يتطلب ملاحظة دليل أو رابطاً'; end if;
  if coalesce(p_url, '') <> '' and p_url !~* '^https?://' then raise exception 'الرابط يجب أن يبدأ بـ https://'; end if;
  update app.dsu_tasks set status = p_status,
    evidence_note = case when p_status = 'done' then nullif(btrim(p_note), '') else evidence_note end,
    evidence_url = case when p_status = 'done' then nullif(btrim(p_url), '') else evidence_url end,
    closed_at = case when p_status = 'done' then now() else null end
  where id = p_id;
  if t.decision_id is not null then
    update app.dsu_decisions set
      status = case when p_status = 'done' then 'closed' when p_status = 'in_progress' then 'in_progress' else 'open' end,
      closed_at = case when p_status = 'done' then now() else null end,
      close_note = case when p_status = 'done' then nullif(btrim(p_note), '') else null end,
      evidence_url = case when p_status = 'done' then nullif(btrim(p_url), '') else null end
    where id = t.decision_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.dsu_api_close_decision(p_id uuid, p_note text, p_url text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d record;
begin
  perform private.dsu_require(array['file_owner','dsu_admin','data_steward','kpi_approver','ceo']);
  select * into d from app.dsu_decisions where id = p_id for update;
  if not found then raise exception 'القرار غير موجود'; end if;
  if d.assignee_user_id is distinct from (select auth.uid()) and not private.dsu_has(array['dsu_admin']) then raise exception 'يغلق القرار المسند إليه أو مسؤول الوحدة' using errcode = '42501'; end if;
  if coalesce(btrim(p_note), '') = '' and coalesce(btrim(p_url), '') = '' then raise exception 'الإغلاق يتطلب ملاحظة دليل أو رابطاً'; end if;
  update app.dsu_decisions set status = 'closed', closed_at = now(), close_note = nullif(btrim(p_note), ''), evidence_url = nullif(btrim(p_url), '') where id = p_id;
  update app.dsu_tasks set status = 'done', closed_at = now(), evidence_note = nullif(btrim(p_note), ''), evidence_url = nullif(btrim(p_url), '') where decision_id = p_id and status <> 'done';
  return jsonb_build_object('ok', true);
end $$;

-- ---------- KPI readings: steward drafts, owner approves ----------
create function public.dsu_api_kpi_draft(p_kpi uuid, p_period text, p_value numeric) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare k record; v_id uuid;
begin
  perform private.dsu_require(array['data_steward','dsu_admin']);
  select * into k from app.dsu_kpis where id = p_kpi;
  if not found then raise exception 'المؤشر غير موجود'; end if;
  if not private.dsu_has(array['dsu_admin']) and not exists (select 1 from app.dsu_user_roles r where r.user_id = (select auth.uid()) and r.role = 'data_steward' and r.department = k.owner_department) then
    raise exception 'يُدخل القراءة منسق بيانات إدارة «%»', k.owner_department using errcode = '42501';
  end if;
  if p_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'الفترة بصيغة YYYY-MM'; end if;
  if p_value is null then raise exception 'القيمة مطلوبة'; end if;
  select id into v_id from app.dsu_kpi_readings where kpi_id = p_kpi and period = p_period and approval_status in ('draft','rejected') order by entered_at desc limit 1;
  if v_id is not null then
    update app.dsu_kpi_readings set value = p_value, approval_status = 'draft', reject_reason = null, entered_by = (select auth.uid()), entered_at = now() where id = v_id;
  else
    insert into app.dsu_kpi_readings(kpi_id, period, value, entered_by) values (p_kpi, p_period, p_value, (select auth.uid())) returning id into v_id;
  end if;
  perform private.dsu_notify(k.owner_user_id, 'reading_pending', 'قراءة بانتظار اعتمادك: ' || k.name, p_period || ' = ' || p_value::text, '/decision-support/my', 'reading:' || v_id || ':' || extract(epoch from now())::bigint);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create function public.dsu_api_kpi_review(p_reading uuid, p_approve boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r record; k record;
begin
  perform private.dsu_require(array['kpi_approver','dsu_admin']);
  select * into r from app.dsu_kpi_readings where id = p_reading for update;
  if not found then raise exception 'القراءة غير موجودة'; end if;
  select * into k from app.dsu_kpis where id = r.kpi_id;
  if not ((k.owner_user_id = (select auth.uid()) and private.dsu_has(array['kpi_approver'])) or (k.owner_user_id is null and private.dsu_has(array['dsu_admin']))) then
    raise exception 'يعتمد القراءة معتمد المؤشر «%»', k.name using errcode = '42501';
  end if;
  if r.approval_status <> 'draft' then raise exception 'القراءة ليست مسودة'; end if;
  if r.entered_by = (select auth.uid()) then raise exception 'لا يعتمد الشخص قراءة أدخلها بنفسه' using errcode = '42501'; end if;
  if not p_approve and coalesce(btrim(p_reason), '') = '' then raise exception 'سبب الرفض مطلوب'; end if;
  update app.dsu_kpi_readings set approval_status = case when p_approve then 'approved' else 'rejected' end,
    reject_reason = case when p_approve then null else btrim(p_reason) end, approved_by = (select auth.uid()), approved_at = now()
  where id = p_reading;
  if not p_approve then
    perform private.dsu_notify(r.entered_by, 'reading_rejected', 'رُفضت قراءة ' || k.name, r.period || ': ' || btrim(p_reason), '/decision-support/my', 'rejected:' || r.id || ':' || extract(epoch from now())::bigint);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.dsu_api_notifications_read(p_ids bigint[]) returns void language plpgsql security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null then raise exception 'يلزم تسجيل الدخول' using errcode = '28000'; end if;
  update app.dsu_notifications set read_at = now() where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any(p_ids));
end $$;

-- ---------- unit admin ----------
create function public.dsu_api_admin() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_today date := private.dsu_today(); v_last text := to_char(private.dsu_today() - interval '1 month', 'YYYY-MM');
begin
  perform private.dsu_require(array['dsu_admin']);
  return jsonb_build_object(
    'today', v_today, 'last_period', v_last,
    'settings', (select jsonb_object_agg(key, value) from app.dsu_settings),
    'files', private.dsu_files_json(null, true),
    'kpis', private.dsu_kpis_json(null, true),
    'uploads', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'file_name', u.file_name, 'department', u.department,
        'uploaded_at', u.uploaded_at, 'uploaded_by_name', private.dsu_name(u.uploaded_by), 'accepted', u.accepted, 'rejected', u.rejected,
        'reasons', u.reasons, 'status', u.status, 'published_at', u.published_at, 'publish_result', u.publish_result,
        'summary', jsonb_build_object('files', jsonb_array_length(coalesce(u.payload -> 'files', '[]')), 'kpis', jsonb_array_length(coalesce(u.payload -> 'kpis', '[]')), 'decisions', jsonb_array_length(coalesce(u.payload -> 'decisions', '[]'))))
        order by u.uploaded_at desc) from app.dsu_uploads u), '[]'::jsonb),
    'demo', jsonb_build_object('files', (select count(*) from app.dsu_critical_files where is_demo), 'kpis', (select count(*) from app.dsu_kpis where is_demo)),
    'compliance', coalesce((
      with dept_users as (select distinct on (user_id) user_id, department from app.dsu_user_roles where department is not null order by user_id, role),
           depts as (select department from dept_users union select owner_department from app.dsu_kpis)
      select jsonb_agg(jsonb_build_object(
        'department', d.department,
        'files_total', (select count(*) from app.dsu_critical_files f join dept_users u on u.user_id = f.owner_user_id where u.department = d.department and f.is_active),
        'files_on_time', (select count(*) from app.dsu_critical_files f join dept_users u on u.user_id = f.owner_user_id where u.department = d.department and f.is_active and (f.next_action_due is null or f.next_action_due >= v_today)),
        'tasks_closed', (select count(*) from app.dsu_tasks t join dept_users u on u.user_id = t.owner_user_id where u.department = d.department and t.status = 'done'),
        'tasks_closed_on_time', (select count(*) from app.dsu_tasks t join dept_users u on u.user_id = t.owner_user_id where u.department = d.department and t.status = 'done' and (t.due_date is null or (t.closed_at at time zone 'Asia/Riyadh')::date <= t.due_date)),
        'kpis_total', (select count(*) from app.dsu_kpis k where k.owner_department = d.department),
        'kpis_approved_last', (select count(distinct k.id) from app.dsu_kpis k join app.dsu_kpi_readings r on r.kpi_id = k.id where k.owner_department = d.department and r.period = v_last and r.approval_status = 'approved'))
        order by d.department) from depts d), '[]'::jsonb));
end $$;

create function public.dsu_api_save_file(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_active int;
begin
  perform private.dsu_require(array['ceo','dsu_admin']);
  if coalesce(btrim(p ->> 'code'), '') = '' or coalesce(btrim(p ->> 'title'), '') = '' then raise exception 'الرمز والعنوان مطلوبان'; end if;
  if nullif(p ->> 'owner_user_id', '') is null then raise exception 'المالك مطلوب (مالك واحد لكل ملف)'; end if;
  if not exists (select 1 from app.profile where user_id = (p ->> 'owner_user_id')::uuid and status = 'active') then raise exception 'المالك غير مفعّل'; end if;
  if v_id is null then
    insert into app.dsu_critical_files(code, title, owner_user_id, vp_user_id, status, next_action, next_action_due, is_active, updated_by)
    values (btrim(p ->> 'code'), btrim(p ->> 'title'), (p ->> 'owner_user_id')::uuid, nullif(p ->> 'vp_user_id', '')::uuid,
            coalesce(nullif(p ->> 'status', ''), 'green'), nullif(btrim(p ->> 'next_action'), ''), nullif(p ->> 'next_action_due', '')::date, true, (select auth.uid()))
    returning id into v_id;
  else
    update app.dsu_critical_files set code = btrim(p ->> 'code'), title = btrim(p ->> 'title'), owner_user_id = (p ->> 'owner_user_id')::uuid,
      vp_user_id = nullif(p ->> 'vp_user_id', '')::uuid, is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      updated_at = now(), updated_by = (select auth.uid())
    where id = v_id;
  end if;
  select count(*) into v_active from app.dsu_critical_files where is_active;
  return jsonb_build_object('ok', true, 'id', v_id, 'active', v_active, 'over_hint', v_active > private.dsu_setting('max_active_files_hint'));
end $$;

create function public.dsu_api_save_kpi(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  perform private.dsu_require(array['dsu_admin']);
  if coalesce(btrim(p ->> 'code'), '') = '' or coalesce(btrim(p ->> 'name'), '') = '' or coalesce(btrim(p ->> 'owner_department'), '') = '' then raise exception 'الرمز والاسم والإدارة مطلوبة'; end if;
  if p ->> 'direction' not in ('higher','lower') then raise exception 'الاتجاه غير صالح'; end if;
  if (p ->> 'target') is null then raise exception 'المستهدف مطلوب'; end if;
  if v_id is null then
    insert into app.dsu_kpis(code, name, owner_department, owner_user_id, unit, direction, target, frequency, linked_objective)
    values (btrim(p ->> 'code'), btrim(p ->> 'name'), btrim(p ->> 'owner_department'), nullif(p ->> 'owner_user_id', '')::uuid, nullif(btrim(p ->> 'unit'), ''),
            p ->> 'direction', (p ->> 'target')::numeric, coalesce(nullif(p ->> 'frequency', ''), 'monthly'), nullif(btrim(p ->> 'linked_objective'), ''))
    returning id into v_id;
  else
    update app.dsu_kpis set code = btrim(p ->> 'code'), name = btrim(p ->> 'name'), owner_department = btrim(p ->> 'owner_department'),
      owner_user_id = nullif(p ->> 'owner_user_id', '')::uuid, unit = nullif(btrim(p ->> 'unit'), ''), direction = p ->> 'direction',
      target = (p ->> 'target')::numeric, frequency = coalesce(nullif(p ->> 'frequency', ''), frequency), linked_objective = nullif(btrim(p ->> 'linked_objective'), '')
    where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create function public.dsu_api_set_role(p_user uuid, p_role text, p_on boolean, p_department text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not (private.dsu_has(array['dsu_admin']) or private.has_any_role(array['platform_admin']::app.role_name[])) then
    raise exception 'يعيّن أدوار الوحدة مسؤولها أو مسؤول المنصة' using errcode = '42501';
  end if;
  if p_role not in ('ceo','dsu_admin','file_owner','data_steward','kpi_approver') then raise exception 'دور غير صالح'; end if;
  if p_on then
    if p_role = 'data_steward' and coalesce(btrim(p_department), '') = '' then raise exception 'منسق البيانات يحتاج إدارة'; end if;
    insert into app.dsu_user_roles(user_id, role, department, created_by) values (p_user, p_role, nullif(btrim(p_department), ''), (select auth.uid()))
    on conflict (user_id, role) do update set department = excluded.department;
  else
    delete from app.dsu_user_roles where user_id = p_user and role = p_role;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.dsu_api_save_settings(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare k text; o numeric; v numeric; c numeric;
begin
  perform private.dsu_require(array['dsu_admin']);
  for k in select jsonb_object_keys(p) loop
    if not exists (select 1 from app.dsu_settings where key = k) then raise exception 'إعداد غير معروف: %', k; end if;
  end loop;
  o := coalesce((p ->> 'esc_owner_days')::numeric, private.dsu_setting('esc_owner_days'));
  v := coalesce((p ->> 'esc_vp_days')::numeric, private.dsu_setting('esc_vp_days'));
  c := coalesce((p ->> 'esc_ceo_days')::numeric, private.dsu_setting('esc_ceo_days'));
  if not (o >= 1 and o < v and v < c and c <= 365) then raise exception 'عتبات التصعيد يجب أن تكون تصاعدية (المالك < نائب الرئيس < الرئيس)'; end if;
  if p ? 'yellow_gap' and not ((p ->> 'yellow_gap')::numeric > 0 and (p ->> 'yellow_gap')::numeric < 1) then raise exception 'نسبة الأصفر بين 0 و1'; end if;
  update app.dsu_settings s set value = (p ->> s.key)::numeric, updated_at = now(), updated_by = (select auth.uid()) where p ? s.key;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Excel uploads ----------
/** Owner names/e-mails from Excel → active user ids (exact e-mail, or exact full name). */
create function public.dsu_api_match_users(p_names text[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.dsu_require(array['data_steward','dsu_admin']);
  return coalesce((select jsonb_object_agg(n, m.user_id) from unnest(p_names) n
    left join lateral (select p.user_id from app.profile p where p.status = 'active'
                       and (lower(p.email) = lower(btrim(n)) or btrim(p.full_name) = btrim(n)) limit 1) m on true), '{}'::jsonb);
end $$;

create function public.dsu_api_upload_save(p_file_name text, p_department text, p_payload jsonb, p_accepted int, p_rejected int, p_reasons jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  perform private.dsu_require(array['data_steward','dsu_admin']);
  if coalesce(btrim(p_file_name), '') = '' then raise exception 'اسم الملف مطلوب'; end if;
  if jsonb_typeof(p_payload) <> 'object' then raise exception 'محتوى غير صالح'; end if;
  if length(p_payload::text) > 3000000 then raise exception 'المحتوى أكبر من المسموح'; end if;
  insert into app.dsu_uploads(uploaded_by, file_name, department, accepted, rejected, reasons, payload)
  values ((select auth.uid()), left(p_file_name, 200), nullif(btrim(p_department), ''), p_accepted, p_rejected, coalesce(p_reasons, '[]'::jsonb), p_payload)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

/** Publish: files upserted by code, KPI dictionary upserted, readings ALWAYS enter as drafts, decisions imported once. */
create function public.dsu_api_upload_publish(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare u record; r jsonb; f record; v_owner uuid; v_kpi uuid; n_files int := 0; n_kpis int := 0; n_read int := 0; n_dec int := 0; n_skip int := 0;
  v_seq int; v_file uuid; v_changes jsonb;
begin
  perform private.dsu_require(array['dsu_admin']);
  select * into u from app.dsu_uploads where id = p_id for update;
  if not found then raise exception 'الرفعة غير موجودة'; end if;
  if u.status = 'published' then raise exception 'نُشرت هذه الرفعة سابقاً'; end if;

  for r in select value from jsonb_array_elements(coalesce(u.payload -> 'files', '[]')) loop
    v_owner := (r ->> 'owner_user_id')::uuid;
    if v_owner is null or not exists (select 1 from app.profile where user_id = v_owner and status = 'active') then n_skip := n_skip + 1; continue; end if;
    select * into f from app.dsu_critical_files where code = r ->> 'code';
    if found then
      v_changes := '{}'::jsonb;
      if f.status is distinct from r ->> 'status' then v_changes := v_changes || jsonb_build_object('status', jsonb_build_object('old', f.status, 'new', r ->> 'status')); end if;
      if f.next_action is distinct from r ->> 'next_action' then v_changes := v_changes || jsonb_build_object('next_action', jsonb_build_object('old', f.next_action, 'new', r ->> 'next_action')); end if;
      if f.next_action_due::text is distinct from r ->> 'next_action_due' then v_changes := v_changes || jsonb_build_object('next_action_due', jsonb_build_object('old', f.next_action_due, 'new', r ->> 'next_action_due')); end if;
      update app.dsu_critical_files set title = r ->> 'title', owner_user_id = v_owner, status = r ->> 'status', next_action = r ->> 'next_action',
        next_action_due = (r ->> 'next_action_due')::date, blocker = nullif(r ->> 'blocker', ''), ceo_decision_needed = nullif(r ->> 'ceo_decision_needed', ''),
        is_active = true, updated_at = now(), updated_by = u.uploaded_by
      where id = f.id;
      if v_changes <> '{}'::jsonb then insert into app.dsu_file_updates(file_id, changed_by, changes) values (f.id, u.uploaded_by, v_changes); end if;
    else
      insert into app.dsu_critical_files(code, title, owner_user_id, status, next_action, next_action_due, blocker, ceo_decision_needed, updated_by)
      values (r ->> 'code', r ->> 'title', v_owner, r ->> 'status', r ->> 'next_action', (r ->> 'next_action_due')::date, nullif(r ->> 'blocker', ''), nullif(r ->> 'ceo_decision_needed', ''), u.uploaded_by);
    end if;
    n_files := n_files + 1;
  end loop;

  for r in select value from jsonb_array_elements(coalesce(u.payload -> 'kpis', '[]')) loop
    insert into app.dsu_kpis(code, name, owner_department, unit, direction, target)
    values (r ->> 'code', r ->> 'name', r ->> 'department', nullif(r ->> 'unit', ''), r ->> 'direction', (r ->> 'target')::numeric)
    on conflict (code) do update set name = excluded.name, owner_department = excluded.owner_department,
      unit = coalesce(excluded.unit, app.dsu_kpis.unit), direction = excluded.direction, target = excluded.target
    returning id into v_kpi;
    n_kpis := n_kpis + 1;
    if not exists (select 1 from app.dsu_kpi_readings where kpi_id = v_kpi and period = r ->> 'period' and value = (r ->> 'value')::numeric and approval_status in ('draft','approved')) then
      insert into app.dsu_kpi_readings(kpi_id, period, value, approval_status, entered_by, upload_id)
      values (v_kpi, r ->> 'period', (r ->> 'value')::numeric, 'draft', u.uploaded_by, u.id);
      n_read := n_read + 1;
      perform private.dsu_notify((select owner_user_id from app.dsu_kpis where id = v_kpi), 'reading_pending', 'قراءات بانتظار اعتمادك',
        'من رفعة «' || u.file_name || '»', '/decision-support/my', 'upload-reading:' || u.id || ':' || v_kpi);
    end if;
  end loop;

  for r in select value from jsonb_array_elements(coalesce(u.payload -> 'decisions', '[]')) loop
    if exists (select 1 from app.dsu_decisions where number = r ->> 'number') then n_skip := n_skip + 1; continue; end if;
    v_owner := (r ->> 'owner_user_id')::uuid;
    if v_owner is null then n_skip := n_skip + 1; continue; end if;
    v_seq := nullif(regexp_replace(r ->> 'number', '\D', '', 'g'), '')::int;
    if v_seq is null or exists (select 1 from app.dsu_decisions where seq = v_seq) then n_skip := n_skip + 1; continue; end if;
    select id into v_file from app.dsu_critical_files where code = r ->> 'file' or title = r ->> 'file' limit 1;
    insert into app.dsu_decisions(seq, number, file_id, date, type, text, assignee_user_id, due_date, status, decided_by, closed_at, imported)
    values (v_seq, r ->> 'number', v_file, coalesce((r ->> 'date')::date, private.dsu_today()), 'direct', r ->> 'text', v_owner, (r ->> 'due')::date,
            r ->> 'status', null, case when r ->> 'status' = 'closed' then now() end, true);
    update app.dsu_counters set value = greatest(value, v_seq) where name = 'decision';
    n_dec := n_dec + 1;
  end loop;

  update app.dsu_uploads set status = 'published', published_by = (select auth.uid()), published_at = now(),
    publish_result = jsonb_build_object('files', n_files, 'kpis', n_kpis, 'readings', n_read, 'decisions', n_dec, 'skipped', n_skip)
  where id = p_id;
  return jsonb_build_object('ok', true, 'files', n_files, 'kpis', n_kpis, 'readings', n_read, 'decisions', n_dec, 'skipped', n_skip);
end $$;

do $$ declare f text; begin
  foreach f in array array['dsu_api_me()','dsu_api_users()','dsu_api_board()','dsu_api_decide(uuid,text,text,uuid,date)','dsu_api_undo_decision(uuid)',
    'dsu_api_my()','dsu_api_update_file(uuid,jsonb)','dsu_api_task_status(uuid,text,text,text)','dsu_api_close_decision(uuid,text,text)',
    'dsu_api_kpi_draft(uuid,text,numeric)','dsu_api_kpi_review(uuid,boolean,text)','dsu_api_notifications_read(bigint[])','dsu_api_admin()',
    'dsu_api_save_file(jsonb)','dsu_api_save_kpi(jsonb)','dsu_api_set_role(uuid,text,boolean,text)','dsu_api_save_settings(jsonb)',
    'dsu_api_match_users(text[])','dsu_api_upload_save(text,text,jsonb,int,int,jsonb)','dsu_api_upload_publish(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
revoke all on function private.dsu_days_late(date), private.dsu_esc_level(int), private.dsu_kpi_status(text,numeric,numeric),
  private.dsu_files_json(uuid,boolean), private.dsu_decisions_json(uuid), private.dsu_kpis_json(uuid[],boolean) from public, anon, authenticated;
