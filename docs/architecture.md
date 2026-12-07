# معمارية «صحة» — الحالة الحالية (المرحلة 0)

هذا وصف ما هو قائم الآن، لا ما هو مخطط. التغييرات المخططة لها ADR في `docs/adr/`.

```mermaid
flowchart RL
  subgraph Browser["المتصفح (Next.js 16 على Vercel)"]
    UI["الصفحات والمكونات\napps/web/app · components"]
    ENG["محركات حتمية في المتصفح\nlib/cortex (فهم الأعمدة، التوصية، الاستنتاجات)\nlib/ingest · lib/clean (قراءة Excel وتنظيفه)"]
  end
  subgraph Supabase["Supabase (فرانكفورت)"]
    AUTH["Auth\nبريد + كلمة مرور"]
    REST["PostgREST\nالمخطط المكشوف: public (دوال فقط)"]
    subgraph DB["Postgres"]
      API["public.api_* (42 دالة)\nSECURITY DEFINER · search_path=''"]
      SVC["public.svc_* (7 دوال)\nservice_role فقط"]
      PRIV["private.*\nفحص الأدوار، الخصوصية، التدقيق"]
      APP["app.* (26 جدولاً)\nغير مكشوف · RLS مفعّل · بلا صلاحيات للأدوار"]
      AUD["audit.event\nسجل متسلسل بالتجزئة لا يُعدّل"]
    end
    EF["Edge Functions\nai · cortex"]
  end
  ANT["Anthropic API"]
  UI --> ENG
  UI -- "JWT" --> AUTH
  UI -- "rpc(api_*)" --> REST --> API --> PRIV --> APP
  API --> AUD
  UI -- "JWT" --> EF -- "svc_* بهوية الخدمة" --> SVC --> APP
  EF -- "ملفات تعريف ومجمّعات فقط" --> ANT
```

## مسار التفويض

- كل قراءة وكتابة من المتصفح تمر عبر دالة `public.api_*` واحدة. الدالة تتحقق من الدور بـ `private.require_any(...)` وتستخدم `auth.uid()`، ولا تقبل دوراً من المستدعي.
- الجداول كلها في مخطط `app` غير المكشوف. الأدوار `anon` و`authenticated` لا تملك USAGE عليه ولا أي صلاحية على جداوله (تحقق في 2026-12-07، انظر ADR-0002).
- دوال `svc_*` تستدعيها دوال Edge بهوية `service_role` بعد التحقق من JWT المستخدم، ولا يملكها `authenticated`.

## الأدوار

| الدور | ما يملكه |
|---|---|
| executive_viewer | قراءة المنشور: المؤشرات، البيانات المعتمدة، اللوحات المنشورة، المحلل |
| report_editor | رفع البيانات وتعديلها، بناء اللوحات |
| data_steward | مثل محرر التقارير، مع مسؤولية جودة البيانات |
| approver | اعتماد البيانات والدفعات، نشر اللوحات |
| platform_admin | المستخدمون والصلاحيات، الإعدادات، البيانات الاصطناعية |
| auditor | سجل التدقيق والتحقق من سلامته |

المصفوفة الكاملة (كل دالة × كل دور) هي `supabase/tests/database/010_authorization_matrix.sql`، وهي المرجع.

## الذكاء الاصطناعي

- دالتا Edge: `ai` (الإحاطة، العرض، المحلل، التنظيم) و`cortex` (تركيب اللوحة، التحسين، القراءة الاستشارية).
- المفتاح في متغيرات Edge أو Vault، ولا يصل للمتصفح (فحص `check:bundle` في CI).
- الأرقام تُحسب في الكود، والنموذج يصوغ فقط. القراءة الاستشارية تمر بمدقق يرفض أي رقم لم يحسبه المحرك (`lib/cortex/findings.ts`).
- كل الصفحات تعمل والمفتاح معطّل (اختبار Playwright رقم 5).

## الاختبارات

| الطبقة | الأداة | المكان |
|---|---|---|
| الوحدات | vitest | `apps/web/lib/**/*.test.ts` |
| التفويض والسلوك | pgTAP | `supabase/tests/database/` |
| المسارات الخمسة | Playwright (فاتح وداكن) | `apps/web/e2e/` |
| الأسرار | gitleaks + `check:bundle` | CI |

تشغيل pgTAP بلا Docker: `supabase/local/test-db.sh` (Postgres محلي مع `supabase/local/supabase_shim.sql`). CI يستخدم Supabase الحقيقي (`supabase db start && supabase test db`).
