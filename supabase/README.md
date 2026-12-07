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

## dataset_folders (2026-12-06)
- `app.dataset.folder` (one folder per uploaded workbook by default) and `app.dataset.sheet`.
- `api_submit_dataset(..., p_folder, p_sheet)`, `api_organize_dataset(p_id, p_name, p_folder)`, `api_rename_folder(p_old, p_new)` — builders only, audited. Names only; data and approval status unchanged.
- Edge `ai` gives the model record counts and shares for text/status columns; edge `cortex` lets the model pick a chart type per question among validated options.

## dataset_editing (2026-12-06)
- `api_edit_dataset(p_id, p_ops)`: delete_rows, delete_column, rename_column, add_column (values computed in the browser, PII-scanned), set_cell. Builders only; column types re-derived; cached AI readings cleared; audited.
- Editing a published dataset keeps it visible but sets `modified_after_approval`; `api_accept_dataset_edit` lets a different approver accept it.
- `api_dataset` now returns `row_nos` for stable row addressing.

## allow_self_approval (2026-12-07)
- `app.setting.allow_self_approval = 'true'` (owner's request): the uploader may approve their own datasets, KPI batches and post-approval edits. Every such action is logged with `self_approved: true`. Set to `'false'` to restore separation of duties.
- `api_review_datasets(p_ids, p_decision, p_note)` approves/rejects many datasets at once (folder approval).
