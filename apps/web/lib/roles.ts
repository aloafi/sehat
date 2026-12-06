import type { RoleName } from "./types";

export const ROLES: { key: RoleName; label: string; hint: string }[] = [
  { key: "executive_viewer", label: "الرئيس التنفيذي / مشاهد", hint: "يرى اللوحات المنشورة ويسأل الذكاء الاصطناعي عن كل رسم" },
  { key: "report_editor", label: "مصمم اللوحات", hint: "يرفع ملفات Excel ويبني اللوحات بالسحب والإفلات" },
  { key: "data_steward", label: "أمين البيانات", hint: "يرفع البيانات ويتابع جودتها" },
  { key: "approver", label: "المعتمِد", hint: "يعتمد البيانات وينشر اللوحات للرئيس التنفيذي" },
  { key: "platform_admin", label: "مسؤول المنصة", hint: "يدير المستخدمين والصلاحيات" },
  { key: "auditor", label: "المدقّق", hint: "يطّلع على سجل التدقيق ويتحقق من سلامته" },
];

export const roleLabel = (r: RoleName) => ROLES.find((x) => x.key === r)?.label ?? r;

export const can = {
  viewData: (r: RoleName[]) => r.some((x) => ["executive_viewer", "report_editor", "data_steward", "approver"].includes(x)),
  viewRegistry: (r: RoleName[]) => r.length > 0,
  studio: (r: RoleName[]) => r.some((x) => ["report_editor", "data_steward", "approver", "platform_admin"].includes(x)),
  home: (r: RoleName[]) => r.some((x) => ["executive_viewer", "report_editor", "data_steward", "approver", "platform_admin"].includes(x)),
  datasets: (r: RoleName[]) => r.some((x) => ["executive_viewer", "report_editor", "data_steward", "approver", "platform_admin"].includes(x)),
  upload: (r: RoleName[]) => r.some((x) => ["report_editor", "data_steward"].includes(x)),
  batches: (r: RoleName[]) => r.some((x) => ["report_editor", "data_steward", "approver", "platform_admin", "auditor"].includes(x)),
  audit: (r: RoleName[]) => r.some((x) => ["auditor", "platform_admin"].includes(x)),
  admin: (r: RoleName[]) => r.includes("platform_admin"),
};
