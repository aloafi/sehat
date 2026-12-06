"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Inbox, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type { Batch, BatchRow } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, Empty, PageHeader, Sheet, Skeleton } from "@/components/ui";

const statusMeta: Record<Batch["status"], { label: string; cls: string }> = {
  submitted: { label: "بانتظار الاعتماد", cls: "bg-warn-bg text-warn" },
  published: { label: "معتمدة ومنشورة", cls: "bg-good-bg text-good" },
  rejected: { label: "مرفوضة", cls: "bg-bad-bg text-bad" },
};

type Filter = "all" | Batch["status"];

export default function BatchesPage() {
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, BatchRow[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [review, setReview] = useState<{ batch: Batch; decision: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBatches(null);
    api.batches().then(setBatches).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function toggle(b: Batch) {
    const next = open === b.id ? null : b.id;
    setOpen(next);
    if (next && !rows[b.id] && b.status !== "rejected" && !b.synthetic) {
      try {
        const r = await api.batchRows(b.id);
        setRows((s) => ({ ...s, [b.id]: r }));
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }

  async function decide() {
    if (!review) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.reviewBatch(review.batch.id, review.decision, note.trim() || null);
      setOk(
        r.status === "published"
          ? `اعتُمدت الدفعة ونُشرت ${r.published} قيمة${r.superseded ? ` (حلّت محل ${r.superseded} قيمة سابقة)` : ""}.`
          : "رُفضت الدفعة وسُجّل السبب.",
      );
      setReview(null);
      setNote("");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const list = (batches ?? []).filter((b) => filter === "all" || b.status === filter);
  const pending = (batches ?? []).filter((b) => b.can_review).length;

  return (
    <div>
      <PageHeader
        title="الدفعات والاعتماد"
        subtitle="كل دفعة تُعتمد من شخص غير الذي رفعها قبل أن تظهر في لوحة القيادة"
        actions={<button className="btn btn-outline" onClick={load}><RefreshCw className="size-4" aria-hidden /> تحديث</button>}
      />
      {error && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}
      {ok && <div className="mb-4"><Alert kind="success" onClose={() => setOk(null)}>{ok}</Alert></div>}
      {pending > 0 && <div className="mb-4"><Alert>لديك <span className="num">{pending}</span> دفعة بانتظار قرارك.</Alert></div>}

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 scroll-thin" role="tablist">
        {(["all", "submitted", "published", "rejected"] as Filter[]).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`chip min-h-9 px-4 text-sm ${filter === f ? "bg-primary text-on-primary" : "bg-surface-2 text-muted"}`}
          >
            {f === "all" ? "الكل" : statusMeta[f].label}
          </button>
        ))}
      </div>

      {!batches ? (
        <div className="grid gap-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : list.length === 0 ? (
        <Empty icon={<Inbox className="size-8" />} title="لا توجد دفعات" />
      ) : (
        <ul className="grid gap-3">
          {list.map((b) => {
            const m = statusMeta[b.status];
            const isOpen = open === b.id;
            return (
              <li key={b.id} className="card overflow-hidden">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <button className="flex min-w-0 flex-1 items-start gap-3 text-right" onClick={() => toggle(b)} aria-expanded={isOpen}>
                    <ChevronDown className={`mt-1 size-4 shrink-0 text-muted transition ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold" dir="auto">{b.file}</p>
                        <span className={`chip ${m.cls}`}>{m.label}</span>
                        {b.synthetic && <span className="chip bg-surface-2 text-muted">تجريبية</span>}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        <span className="num">{b.rows}</span> صف · رفعها {b.created_by} · {fmtDateTime(b.created_at)}
                      </p>
                      {b.reviewed_by && (
                        <p className="mt-0.5 text-xs text-muted">القرار: {b.reviewed_by} · {b.reviewed_at && fmtDateTime(b.reviewed_at)}</p>
                      )}
                    </div>
                  </button>
                  {b.can_review && (
                    <div className="flex gap-2 sm:shrink-0">
                      <button className="btn btn-danger flex-1 sm:flex-none" onClick={() => setReview({ batch: b, decision: "reject" })}>رفض</button>
                      <button className="btn btn-primary flex-1 sm:flex-none" onClick={() => setReview({ batch: b, decision: "approve" })}>اعتماد ونشر</button>
                    </div>
                  )}
                  {b.status === "submitted" && b.mine && (
                    <p className="text-xs text-muted sm:max-w-[14rem]">لا يمكنك اعتماد دفعة رفعتِها — يعتمدها معتمِد آخر.</p>
                  )}
                </div>

                {isOpen && (
                  <div className="border-t border-outline bg-surface-2/50 p-4 text-sm sm:p-5">
                    {b.note && <p className="mb-3"><b>ملاحظة:</b> {b.note}</p>}
                    {b.pii && b.pii.length > 0 && (
                      <p className="mb-3 text-bad"><b>نتائج فحص الخصوصية:</b> {b.pii.join("، ")}</p>
                    )}
                    {b.error_list && b.error_list.length > 0 && (
                      <ul className="mb-3 space-y-1">
                        {b.error_list.slice(0, 30).map((e) => (
                          <li key={e.row}>الصف <span className="num">{e.row + 1}</span>: {e.messages.join("، ")}</li>
                        ))}
                      </ul>
                    )}
                    {b.synthetic ? (
                      <p className="text-muted">دفعة البيانات التجريبية المُصطنعة المستخدمة في العرض والتطوير.</p>
                    ) : rows[b.id] ? (
                      rows[b.id].length === 0 ? (
                        <p className="text-muted">لا توجد صفوف محفوظة.</p>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-outline bg-surface-1 scroll-thin">
                          <table className="w-full min-w-[520px] text-sm">
                            <thead className="bg-surface-2 text-xs text-muted">
                              <tr>{["المؤشر", "المنشأة", "الفترة", "البسط", "المقام", "القيمة"].map((h) => <th key={h} className="px-3 py-2 text-right font-semibold">{h}</th>)}</tr>
                            </thead>
                            <tbody className="num">
                              {rows[b.id].map((r) => (
                                <tr key={r.row} className="border-t border-outline">
                                  <td className="px-3 py-2">{r.kpi}</td>
                                  <td className="px-3 py-2">{r.org}</td>
                                  <td className="px-3 py-2">{r.period}</td>
                                  <td className="px-3 py-2">{r.numerator ?? ""}</td>
                                  <td className="px-3 py-2">{r.denominator ?? ""}</td>
                                  <td className="px-3 py-2">{r.value ?? ""}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )
                    ) : b.status !== "rejected" ? (
                      <Skeleton className="h-24" />
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={!!review}
        onClose={() => { setReview(null); setNote(""); }}
        title={review?.decision === "approve" ? "اعتماد الدفعة ونشرها" : "رفض الدفعة"}
      >
        {review && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">
              «{review.batch.file}» · <span className="num">{review.batch.rows}</span> صف · رفعها {review.batch.created_by}
            </p>
            {review.decision === "approve" && (
              <Alert>عند الاعتماد تظهر القيم فوراً في لوحة القيادة، وتحل محل أي قيم سابقة للمؤشر والمنشأة والشهر نفسه. يُسجَّل القرار في سجل التدقيق.</Alert>
            )}
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {review.decision === "reject" ? "سبب الرفض (مطلوب)" : "ملاحظة (اختياري)"}
              <textarea className="field min-h-24" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
            </label>
            <div className="flex gap-2">
              <button className="btn btn-outline flex-1" onClick={() => { setReview(null); setNote(""); }} disabled={busy}>إلغاء</button>
              <button
                className={`btn flex-1 ${review.decision === "approve" ? "btn-primary" : "btn-danger"}`}
                onClick={decide}
                disabled={busy || (review.decision === "reject" && !note.trim())}
              >
                {busy ? "جارٍ…" : review.decision === "approve" ? "اعتماد ونشر" : "تأكيد الرفض"}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
