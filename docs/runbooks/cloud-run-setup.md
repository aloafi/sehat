# Runbook: تجهيز Google Cloud لخدمة `sehat-parser`

**من ينفذه:** صاحبة المشروع (الخطوات 1–3)، والباقي سكربت في `infra/cloudrun/` (المرحلة B).
**الحالة:** لا يُنفذ قبل قرار ADR-0001.

1. أنشئي مشروع Google Cloud باسم المؤسسة (مثال: `sehat-prod`) من https://console.cloud.google.com/projectcreate
2. اربطي حساب فوترة مفعّلاً (Billing → Link a billing account). التكلفة المتوقعة صفر ضمن الإعفاء (ADR-0001)، لكن الربط إلزامي.
3. أعطي حساب المطوّر صلاحية `Owner` مؤقتاً للإعداد الأول فقط، أو نفذي السكربت بنفسك.
4. (سكربت) تفعيل `run.googleapis.com` و`artifactregistry.googleapis.com` و`iamcredentials.googleapis.com`.
5. (سكربت) شبكة VPC بلا Cloud NAT، وحساب خدمة للاستدعاء، وصلاحية `roles/run.invoker` له وحده.
6. (سكربت) بناء الصورة ونشر الخدمة في `europe-west3` بالإعدادات في ADR-0001.
7. ضعي عنوان الخدمة وبيانات حساب الخدمة كأسرار في Supabase Edge Functions (لا في Vercel ولا في المستودع).
