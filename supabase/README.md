# Supabase — مشروع sehat (zrcasadetnqxxyraoeed, eu-central-1)

## الترحيلات المطبّقة (بالترتيب)
| الإصدار | الاسم | المحتوى |
|---|---|---|
| 20261206130005 | core_schema | المخططات app/private/audit، الجداول، RLS، سلسلة بصمات سجل التدقيق |
| 20261206130136 | permissions_and_api | دوال الصلاحيات ودوال `public.api_*` للمؤشرات والدفعات والتدقيق |
| 20261206130203 | synthetic_seed | منشآت ومؤشرات وبيانات تجريبية مُصطنعة (18 شهراً) |
| 20261206130247 | fix_submit_batch_arrays | إصلاح دالة رفع الدفعات |
| 20261206132644 | accounts_activation | حالة الحساب (معلّق/مفعّل/موقوف)، تفعيل الأدمن، الأدمن المحدد |
| 20261206132735 | flexible_datasets | مجموعات البيانات المرنة، فحص الخصوصية، الاعتماد، حذف التجريبي |
| 20261206132803 | ai_conversations_and_seed_dataset | محادثات المساعد ورسائله، دوال الخدمة، مجموعة بيانات تجريبية |
| 20261206133212 | pii_numeric_values | فحص الأرقام الشخصية في الخلايا الرقمية |
| (dashboards_builder) | dashboards_builder | لوحات الاستوديو (مسودة/منشورة/رئيسية)، تخزين قراءات الذكاء الاصطناعي، محادثة لكل رسم |

النص الكامل لكل ترحيل محفوظ في سجل ترحيلات المشروع (`supabase_migrations.schema_migrations`).
للتصدير محلياً: `supabase link --project-ref zrcasadetnqxxyraoeed && supabase db pull`.

## Edge Function: `ai`
- المصدر: `functions/ai/index.ts` (منشور، `verify_jwt=false` لأن الدالة تتحقق من المستخدم بنفسها).
- الإجراءات: `status`، `brief`، `viz`، `insight` (سطر القراءة تحت كل رسم، مخزّن)، `organize` (خطة تنظيف Excel)، `chat` (مؤشرات/بيانات/رسم محدد، مع ذاكرة المحادثة).
- الأسرار المطلوبة: `ANTHROPIC_API_KEY`. اختيارية: `AI_MODEL` (الافتراضي `claude-sonnet-5-5`)، `AI_DAILY_LIMIT` (150)، `ALLOWED_ORIGINS`.
- تقرأ البيانات بصلاحيات المستخدم نفسه؛ الحسابات كلها في قاعدة البيانات أو في الدالة، والنموذج يفسّر فقط.
