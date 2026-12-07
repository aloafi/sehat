# Runbook: كشف مخطط `api` وحده في Supabase

**من ينفذه:** صاحبة المشروع (إعداد في لوحة Supabase، لا migration).
**متى:** بعد دمج المرحلة 0 وتطبيق migration مخطط `api` على قاعدة الإنتاج، وقبل المرحلة H.

1. افتحي https://supabase.com/dashboard/project/zrcasadetnqxxyraoeed/settings/api
2. في **Data API Settings → Exposed schemas**: أضيفي `api`.
3. أبقي `public` مؤقتاً حتى تتحول الواجهة إلى `api` (متغير `NEXT_PUBLIC_DB_SCHEMA=api` في Vercel ثم إعادة النشر).
4. بعد التحقق من عمل الموقع: احذفي `public` و`graphql_public` من القائمة. (`graphql_public` غير مستخدم في المشروع.)
5. احفظي.

**التحقق:** صفحة الرئيسية واللوحات والبيانات تعمل، وطلب `GET /rest/v1/dataset` يُرجع 404.
**التراجع:** أعيدي `public` إلى القائمة واحفظي.
