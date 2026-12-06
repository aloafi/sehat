"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, ShieldX } from "lucide-react";
import { api } from "@/lib/api";
import type { AuditEvent } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, PageHeader, Skeleton } from "@/components/ui";

const actionLabel: Record<string, string> = {
  "user.signup": "تسجيل مستخدم جديد",
  "seed.synthetic_loaded": "تحميل البيانات التجريبية",
  "batch.submitted": "إرسال دفعة للاعتماد",
  "batch.quarantined": "حجز دفعة (اشتباه بيانات شخصية)",
  "batch.validation_failed": "رفض آلي لأخطاء التحقق",
  "batch.published": "اعتماد ونشر دفعة",
  "batch.rejected": "رفض دفعة",
  "role.granted": "منح صلاحية",
  "role.revoked": "سحب صلاحية",
  "user.activated": "تفعيل حساب",
  "user.disabled": "إيقاف حساب",
  "user.enabled": "إعادة تفعيل حساب",
  "dataset.submitted": "رفع مجموعة بيانات",
  "dataset.quarantined": "حجز مجموعة بيانات (اشتباه بيانات شخصية)",
  "dataset.published": "اعتماد ونشر مجموعة بيانات",
  "dataset.rejected": "رفض مجموعة بيانات",
  "dataset.deleted": "حذف مجموعة بيانات",
  "synthetic.deleted": "حذف البيانات التجريبية",
  "ai.chat": "محادثة مع المساعد الذكي",
  "ai.brief": "توليد موجز تنفيذي",
  "ai.viz": "اقتراح عرض بالذكاء الاصطناعي",
};

export default function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [verify, setVerify] = useState<{ ok: boolean; checked: number; broken_at?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.audit(300).then(setEvents).catch((e) => setError(e.message));
  }, []);

  async function check() {
    setBusy(true);
    try {
      setVerify(await api.auditVerify());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="سجل التدقيق"
        subtitle="كل حدث مربوط بالحدث الذي قبله ببصمة تشفيرية، فأي تعديل لاحق يكسر السلسلة"
        actions={<button className="btn btn-primary" onClick={check} disabled={busy}><ShieldCheck className="size-4" aria-hidden /> {busy ? "جارٍ التحقق…" : "التحقق من سلامة السجل"}</button>}
      />
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {verify && (
        <div className="mb-4">
          {verify.ok ? (
            <Alert kind="success">السجل سليم: تحققنا من <span className="num">{verify.checked}</span> حدثاً ولم يُعدَّل أي منها.</Alert>
          ) : (
            <Alert kind="error"><ShieldX className="inline size-4" aria-hidden /> السلسلة مكسورة عند الحدث رقم <span className="num">{verify.broken_at}</span>.</Alert>
          )}
        </div>
      )}

      {!events ? (
        <div className="grid gap-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : (
        <ol className="card divide-y divide-outline">
          {events.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5">
              <div className="min-w-0">
                <p className="font-medium">{actionLabel[e.action] ?? e.action}</p>
                <p className="truncate text-xs text-muted">
                  <span dir="ltr">{e.actor ?? "النظام"}</span>
                  {e.payload && "file" in e.payload ? <> · {String(e.payload.file)}</> : null}
                  {e.payload && "name" in e.payload ? <> · {String(e.payload.name)}</> : null}
                  {e.payload && "role" in e.payload ? <> · {String(e.payload.role)}</> : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs text-muted">
                <span>{fmtDateTime(e.at)}</span>
                <code className="num rounded bg-surface-2 px-1.5 py-0.5" title={e.hash}>#{e.id} · {e.hash.slice(0, 8)}</code>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
