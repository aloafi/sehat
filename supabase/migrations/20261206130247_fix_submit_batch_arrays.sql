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
    v_kpi := null;
    select k.code, k.unit, k.additivity into v_kpi from app.kpi_definition k
      where k.code = upper(btrim(coalesce(rec.obj ->> 'kpi_code', ''))) and k.is_active;
    if not found then v_msgs := array_append(v_msgs, 'رمز المؤشر غير معروف'::text); end if;

    v_org_ok := exists (select 1 from app.org_unit o where o.code = upper(btrim(coalesce(rec.obj ->> 'org_code', ''))) and o.is_current and o.unit_type = 'hospital');
    if not v_org_ok then v_msgs := array_append(v_msgs, 'رمز المنشأة غير معروف'::text); end if;

    v_period := null;
    if coalesce(rec.obj ->> 'period', '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
      v_period := to_date((rec.obj ->> 'period') || '-01', 'YYYY-MM-DD');
      if v_period > date_trunc('month', now())::date then v_msgs := array_append(v_msgs, 'الفترة في المستقبل'::text); end if;
    else
      v_msgs := array_append(v_msgs, 'الفترة يجب أن تكون بصيغة YYYY-MM'::text);
    end if;

    v_num := private.try_num(rec.obj -> 'numerator');
    v_den := private.try_num(rec.obj -> 'denominator');
    v_val := private.try_num(rec.obj -> 'value');

    if v_kpi.code is not null then
      if v_kpi.additivity = 'ratio' then
        if v_num is null or v_den is null then v_msgs := array_append(v_msgs, 'البسط والمقام مطلوبان لهذا المؤشر'::text);
        elsif v_num < 0 or v_den <= 0 then v_msgs := array_append(v_msgs, 'البسط يجب ألا يكون سالباً والمقام أكبر من صفر'::text);
        elsif v_kpi.unit = 'percent' and v_num > v_den then v_msgs := array_append(v_msgs, 'البسط أكبر من المقام'::text);
        end if;
        v_val := null;
      else
        if v_val is null then v_msgs := array_append(v_msgs, 'القيمة مطلوبة لهذا المؤشر'::text);
        elsif v_val < 0 then v_msgs := array_append(v_msgs, 'القيمة سالبة'::text);
        elsif v_kpi.unit in ('percent','score') and v_val > 100 then v_msgs := array_append(v_msgs, 'القيمة أكبر من 100'::text);
        end if;
        v_num := null; v_den := null;
      end if;
    end if;

    v_key := upper(btrim(coalesce(rec.obj ->> 'kpi_code',''))) || '|' || upper(btrim(coalesce(rec.obj ->> 'org_code',''))) || '|' || coalesce(rec.obj ->> 'period','');
    if v_key = any(v_seen) then v_msgs := array_append(v_msgs, 'صف مكرر لنفس المؤشر والمنشأة والفترة'::text); end if;
    v_seen := array_append(v_seen, v_key);

    if coalesce(array_length(v_msgs, 1), 0) = 0 then
      insert into app.staged_row(batch_id, row_no, kpi_code, org_code, period, numerator, denominator, value)
      values (v_batch, rec.rn, v_kpi.code, upper(btrim(rec.obj ->> 'org_code')), v_period, v_num, v_den, v_val);
    else
      v_err_count := v_err_count + 1;
      if jsonb_array_length(v_errors) < 100 then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', rec.rn, 'messages', to_jsonb(v_msgs)));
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
revoke all on function public.api_submit_batch(text, jsonb, jsonb) from public, anon;
grant execute on function public.api_submit_batch(text, jsonb, jsonb) to authenticated;