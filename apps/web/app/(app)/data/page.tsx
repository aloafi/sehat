"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Database, Plus, Table2, Wand2 } from "lucide-react";
import { api } from "@/lib/api";
import type { DatasetMeta } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, Empty, PageHeader, Sheet, Skeleton } from "@/components/ui";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";

const statusMeta: Record<DatasetMeta["status"], { label: string; cls: string }> = {
  submitted: { label: "بانتظار الاعتماد", cls: "bg-warn-bg text-warn" },
  published: { label: "منشورة", cls: "bg-good-bg text-good" },
  rejected: { label: "مرفوضة", cls: "bg-bad-bg text-bad" },
};
const typeName: Record<string, string> = { number: "رقم", date: "تاريخ", category: "تصنيف", text: "نص", empty: "فارغ" };

export default function DataList() {
  const { me } = useAuth();
  const [list, setList] = useState<DatasetMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [review, setReview] = useState<{ d: DatasetMeta; decision: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.datasets().then(setList).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function decide() {
    if (!review) return;
    setBusy(true);
    try {
      await api.reviewDataset(review.d.id, review.decision, note.trim() || null);
      setOk(review.decision === "approve" ? "اعتُمدت البيانات ونُشرت للتنفيذيين." : "رُفضت البيانات وسُجّل السبب.");
      setReview(null);
      setNote("");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="البيانات"
        subtitle="ارفعي ملف Excel، ونظّفيه، ثم ابني منه لوحة بضغطة واحدة"
        actions={me && can.upload(me.roles) ? <Link href="/upload" className="btn btn-primary"><Plus className="size-4" aria-hidden /> رفع ملف</Link> : undefined}
      />
      {me && can.upload(me.roles) && (
        <ol className="mb-5 grid gap-2 sm:grid-cols-3">
          {[["1", "ارفعي الملف", "كل الأوراق والجداول تُقرأ وتُفصل تلقائياً"], ["2", "راجعي ونظّفي", "صحّحي الأعمدة والأرقام المكتوبة كنص والصفوف الزائدة"], ["3", "ابني اللوحة", "يحلل النظام البيانات ويختار أنسب الرسوم ويرتبها"]].map(([n, t, d]) => (
            <li key={n} className="flex items-start gap-3 rounded-2xl bg-surface-2 p-4">
              <span className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-on-primary">{n}</span>
              <span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted">{d}</span></span>
            </li>
          ))}
        </ol>
      )}
      {error && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}
      {ok && <div className="mb-4"><Alert kind="success" onClose={() => setOk(null)}>{ok}</Alert></div>}

      {!list ? (
        <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : list.length === 0 ? (
        <Empty icon={<Database className="size-8" />} title="لا توجد مجموعات بيانات بعد">ارفعي أول ملف من صفحة «رفع البيانات».</Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((d) => (
            <li key={d.id} className="card flex flex-col p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{d.name}</p>
                  {d.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{d.description}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`chip ${statusMeta[d.status].cls}`}>{statusMeta[d.status].label}</span>
                  {d.synthetic && <span className="chip bg-surface-2 text-muted">تجريبية</span>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {d.columns.slice(0, 6).map((c) => (
                  <span key={c.name} className="chip bg-surface-2 font-normal text-muted">{c.name} · {typeName[c.type] ?? c.type}</span>
                ))}
                {d.columns.length > 6 && <span className="chip bg-surface-2 text-muted">+{d.columns.length - 6}</span>}
              </div>
              <p className="mt-3 text-xs text-muted">
                <span className="num">{d.rows.toLocaleString("en-US")}</span> صف · {d.created_by} · {fmtDateTime(d.created_at)}
              </p>
              {d.note && d.status === "rejected" && <p className="mt-1 text-xs text-bad">{d.note}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-outline pt-4">
                {d.status !== "rejected" && (
                  <>
                    {me && can.studio(me.roles) && (
                      <Link href={`/explorer?id=${d.id}&build=1`} className="btn btn-primary min-h-10 flex-1 sm:flex-none">
                        <Wand2 className="size-4" aria-hidden /> ابنِ لوحة
                      </Link>
                    )}
                    <Link href={`/explorer?id=${d.id}`} className="btn btn-tonal min-h-10 flex-1 sm:flex-none">
                      <Table2 className="size-4" aria-hidden /> استكشاف
                    </Link>
                    <Link href={`/data/view?id=${d.id}`} className="btn btn-outline min-h-10 flex-1 sm:flex-none">
                      عرض سريع <ChevronLeft className="size-4" aria-hidden />
                    </Link>
                  </>
                )}
                {d.can_review && (
                  <>
                    <button className="btn btn-danger min-h-10" onClick={() => setReview({ d, decision: "reject" })}>رفض</button>
                    <button className="btn btn-primary min-h-10" onClick={() => setReview({ d, decision: "approve" })}>اعتماد ونشر</button>
                  </>
                )}
                {d.status === "submitted" && d.mine && <span className="text-xs text-muted">يعتمدها معتمِد آخر غيرك</span>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={!!review} onClose={() => { setReview(null); setNote(""); }} title={review?.decision === "approve" ? "اعتماد ونشر البيانات" : "رفض البيانات"}>
        {review && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">«{review.d.name}» · <span className="num">{review.d.rows}</span> صف · رفعها {review.d.created_by}</p>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {review.decision === "reject" ? "سبب الرفض (مطلوب)" : "ملاحظة (اختياري)"}
              <textarea className="field min-h-24" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
            </label>
            <div className="flex gap-2">
              <button className="btn btn-outline flex-1" onClick={() => { setReview(null); setNote(""); }} disabled={busy}>إلغاء</button>
              <button className={`btn flex-1 ${review.decision === "approve" ? "btn-primary" : "btn-danger"}`} onClick={decide}
                disabled={busy || (review.decision === "reject" && !note.trim())}>
                {busy ? "جارٍ…" : review.decision === "approve" ? "اعتماد ونشر" : "تأكيد الرفض"}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
