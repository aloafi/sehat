insert into app.org_unit(code, name_ar, unit_type, parent_code, region_ar) values
 ('C1','التجمع الصحي الشمالي','cluster',null,'الشمال'),
 ('C2','التجمع الصحي الأوسط','cluster',null,'الوسط'),
 ('C3','التجمع الصحي الجنوبي','cluster',null,'الجنوب'),
 ('H01','مستشفى الواحة','hospital','C1','الشمال'),
 ('H02','مستشفى النخيل','hospital','C1','الشمال'),
 ('H03','مستشفى الياسمين','hospital','C1','الشمال'),
 ('H04','مستشفى الريحان','hospital','C2','الوسط'),
 ('H05','مستشفى السدرة','hospital','C2','الوسط'),
 ('H06','مستشفى الغدير','hospital','C2','الوسط'),
 ('H07','مستشفى الأفق','hospital','C3','الجنوب'),
 ('H08','مستشفى الرمال','hospital','C3','الجنوب'),
 ('H09','مستشفى الزهور','hospital','C3','الجنوب');

insert into app.kpi_definition(code, name_ar, description_ar, category_ar, unit, additivity, direction, scale, target, decimals, numerator_ar, denominator_ar, owner_ar) values
 ('BED_OCC','نسبة إشغال الأسرّة','أيام الأسرّة المشغولة مقسومة على أيام الأسرّة المتاحة','الكفاءة التشغيلية','percent','ratio','higher_better',100,85,1,'أيام الأسرّة المشغولة','أيام الأسرّة المتاحة','إدارة العمليات'),
 ('ALOS','متوسط مدة الإقامة','مجموع أيام التنويم مقسوماً على عدد حالات الخروج','الكفاءة التشغيلية','days','ratio','lower_better',1,4.5,1,'أيام التنويم','حالات الخروج','إدارة العمليات'),
 ('ER_WAIT','متوسط الانتظار في الطوارئ','متوسط الدقائق من الوصول إلى أول تقييم طبي','الوصول للخدمة','minutes','ratio','lower_better',1,30,0,'مجموع دقائق الانتظار','زيارات الطوارئ','إدارة الطوارئ'),
 ('OP_VISITS','زيارات العيادات الخارجية','عدد زيارات العيادات الخارجية في الشهر','الوصول للخدمة','count','additive','higher_better',1,null,0,null,null,'إدارة العيادات'),
 ('READMIT_30','إعادة التنويم خلال 30 يوماً','نسبة حالات الخروج التي أُعيد تنويمها خلال 30 يوماً','الجودة وسلامة المرضى','percent','ratio','lower_better',100,10,1,'حالات إعادة التنويم','حالات الخروج','إدارة الجودة'),
 ('HAI_RATE','العدوى المكتسبة في المستشفى','عدد حالات العدوى لكل 1000 يوم مريض','الجودة وسلامة المرضى','per_1000','ratio','lower_better',1000,1.5,2,'حالات العدوى','أيام المرضى','مكافحة العدوى'),
 ('SURG_CANCEL','نسبة إلغاء العمليات','العمليات المجدولة التي أُلغيت في اليوم نفسه','الكفاءة التشغيلية','percent','ratio','lower_better',100,5,1,'العمليات الملغاة','العمليات المجدولة','إدارة العمليات الجراحية'),
 ('PT_SAT','رضا المرضى','درجة رضا المرضى من استبيان الخروج (لا تُجمَّع)','تجربة المريض','score','non_additive','higher_better',1,85,1,null,null,'تجربة المريض'),
 ('NURSE_HC','عدد الكادر التمريضي','عدد الممرضين في نهاية الشهر (يُجمع بين المنشآت لا عبر الزمن)','القوى العاملة','count','semi_additive','higher_better',1,null,0,null,null,'الموارد البشرية');

do $$
declare v_batch uuid;
begin
  perform setseed(0.42);
  insert into app.upload_batch(file_name, status, is_synthetic, review_note, row_count, pii_server)
  values ('synthetic_seed_v1.xlsx', 'published', true, 'بيانات مُصطنعة للتطوير والعرض فقط ولا تمثل أي منشأة حقيقية', 0, '[]'::jsonb)
  returning id into v_batch;

  create temp table tmp_base on commit drop as
  select o.id as org_id, o.code, (120 + floor(random() * 380))::int as beds, random() as q
  from app.org_unit o where o.unit_type = 'hospital' order by o.code;

  create temp table tmp_grid on commit drop as
  select b.*, m.period, m.mi,
         extract(day from (m.period + interval '1 month' - interval '1 day'))::int as days,
         sin(2 * pi() * extract(month from m.period) / 12.0) as seas
  from tmp_base b
  cross join (select d::date as period, (row_number() over (order by d) - 1)::int as mi
              from generate_series(date '2025-06-01', date '2026-11-01', interval '1 month') d) m;

  insert into app.fact_kpi(kpi_id, org_unit_id, period, numerator, denominator, value, batch_id, is_published, is_synthetic)
  select k.id, g.org_id, g.period, x.num, x.den,
         case when k.additivity = 'ratio' then x.num / x.den * k.scale else x.val end,
         v_batch, true, true
  from tmp_grid g
  cross join app.kpi_definition k
  cross join lateral (
    select
      case k.code
        when 'BED_OCC' then round(g.beds * g.days * least(0.98, greatest(0.55, 0.70 + 0.18 * g.q + 0.04 * g.seas + 0.06 * (random() - 0.5) + 0.002 * g.mi)))
        when 'ALOS' then round(g.beds * g.days * 0.16 * least(8, greatest(2.8, 6.0 - 2.0 * g.q + 0.3 * g.seas + 0.6 * (random() - 0.5) - 0.02 * g.mi)))
        when 'ER_WAIT' then round(g.beds * 20 * (1 + 0.1 * g.seas) * greatest(12, 68 - 35 * g.q + 6 * g.seas + 10 * (random() - 0.5) - 0.5 * g.mi))
        when 'READMIT_30' then round(g.beds * g.days * 0.16 * greatest(0.03, 0.13 - 0.06 * g.q + 0.01 * g.seas + 0.02 * (random() - 0.5) - 0.0008 * g.mi))
        when 'HAI_RATE' then round(g.beds * g.days * 0.8 * greatest(0.3, 2.6 - 1.4 * g.q + 0.5 * (random() - 0.5) - 0.02 * g.mi) / 1000)
        when 'SURG_CANCEL' then round(g.beds * 2.5 * greatest(0.01, 0.09 - 0.05 * g.q + 0.02 * (random() - 0.5) - 0.001 * g.mi))
      end as num,
      case k.code
        when 'BED_OCC' then (g.beds * g.days)::numeric
        when 'ALOS' then round(g.beds * g.days * 0.16)
        when 'ER_WAIT' then round(g.beds * 20 * (1 + 0.1 * g.seas))
        when 'READMIT_30' then round(g.beds * g.days * 0.16)
        when 'HAI_RATE' then round(g.beds * g.days * 0.8)
        when 'SURG_CANCEL' then round(g.beds * 2.5)
      end as den,
      case k.code
        when 'OP_VISITS' then round(g.beds * 60 * (1 + 0.15 * g.seas + 0.1 * (random() - 0.5)) * (1 + 0.01 * g.mi))
        when 'NURSE_HC' then round(g.beds * 2.2 * (1 + 0.002 * g.mi))
        when 'PT_SAT' then round(least(97, 74 + 15 * g.q + 4 * (random() - 0.5) + 0.25 * g.mi)::numeric, 1)
      end as val
  ) x;

  update app.upload_batch b set row_count = (select count(*) from app.fact_kpi f where f.batch_id = v_batch) where b.id = v_batch;

  insert into audit.event(actor, actor_email, action, entity, entity_id, payload, hash)
  values (null, 'system', 'seed.synthetic_loaded', 'upload_batch', v_batch::text,
          jsonb_build_object('note', 'synthetic data for development only'), 'pending');
end $$;