"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, FileSpreadsheet, ShieldAlert, UploadCloud } from "lucide-react";
import { api } from "@/lib/api";
import type { Kpi, Org, SubmitResult } from "@/lib/types";
import { parseFile, prevalidate, scan, templateCsv, toRows, type CleanRow, type RowIssue, type ScanResult } from "@/lib/ingest";
import { Alert, PageHeader } from "@/components/ui";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";
import { DatasetUpload } from "@/components/dataset-upload";

type Stage =
  | { k: "idle" }
  | { k: "blocked"; file: string; scan: ScanResult }
  | { k: "ready"; file: string; rows: CleanRow[]; issues: RowIssue[]; scan: ScanResult }
  | { k: "done"; result: SubmitResult };

export default function UploadPage() {
  const { me } = useAuth();
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [stage, setStage] = useState<Stage>({ k: "idle" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [tab, setTab] = useState<"any" | "kpi">("any");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([api.kpis(), api.orgs()])
      .then(([k, o]) => { setKpis(k); setOrgs(o); })
      .catch((e) => setError(e.message));
  }, []);

  if (me && !can.upload(me.roles)) return <Alert>رفع البيانات متاح لدوري «محرر التقارير» و«أمين البيانات».</Alert>;

  function downloadTemplate() {
    const blob = new Blob([templateCsv(kpis, orgs)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sehat-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function handle(file: File) {
    setError(null);
    setBusy(true);
    try {
      const parsed = await parseFile(file);
      const sc = scan(parsed);
      if (sc.findings.length || sc.unknownColumns.length || sc.missingColumns.length) {
        setStage({ k: "blocked", file: file.name, scan: sc });
        return;
      }
      const rows = toRows(parsed);
      if (!rows.length) throw new Error("الملف لا يحتوي صفوف بيانات");
      if (rows.length > 5000) throw new Error("الحد الأقصى 5000 صف في الدفعة الواحدة");
      setStage({ k: "ready", file: file.name, rows, issues: prevalidate(rows, kpis, orgs), scan: sc });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function submit() {
    if (stage.k !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.submitBatch(stage.file, stage.rows, { scanned: true, findings: [], at: new Date().toISOString() });
      setStage({ k: "done", result });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const hospitals = orgs.filter((o) => o.type === "hospital");

  return (
    <div>
      <PageHeader title="رفع البيانات" subtitle="بيانات مجمّعة فقط — يُفحص الملف في متصفحك قبل أن يُرسل، ثم في الخادم" />
      <div className="mb-5 grid max-w-xl grid-cols-2 rounded-full bg-surface-2 p-1 text-sm font-semibold" role="tablist">
        {([["any", "أي بيانات جدولية"], ["kpi", "مؤشرات بالقالب المعتمد"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-10 rounded-full px-3 transition ${tab === k ? "bg-surface-1 text-ink shadow-sm" : "text-muted"}`}>{l}</button>
        ))}
      </div>
      {tab === "any" ? <DatasetUpload /> : <>
      {error && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {stage.k === "idle" && (
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) handle(f); }}
              className={`card flex flex-col items-center justify-center border-2 border-dashed px-6 py-14 text-center transition ${drag ? "border-primary bg-primary-container/40" : "border-outline-strong"}`}
            >
              <UploadCloud className="size-10 text-primary" aria-hidden />
              <p className="mt-3 font-semibold">اسحبي الملف هنا أو اختاريه من جهازك</p>
              <p className="mt-1 text-sm text-muted">‎.xlsx‎ أو ‎.csv‎ · حتى 5 ميجابايت · حتى 5000 صف</p>
              <button className="btn btn-primary mt-5" onClick={() => input.current?.click()} disabled={busy || !kpis.length}>
                <FileSpreadsheet className="size-4" aria-hidden /> {busy ? "جارٍ الفحص…" : "اختيار ملف"}
              </button>
              <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && handle(e.target.files[0])} />
            </div>
          )}

          {stage.k === "blocked" && (
            <div className="card p-5">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 size-6 shrink-0 text-bad" aria-hidden />
                <div className="min-w-0">
                  <h2 className="font-bold">أُوقف الرفع — لم يُرسل أي شيء</h2>
                  <p className="mt-1 text-sm text-muted">الملف «{stage.file}» لا يطابق قالب البيانات المجمّعة.</p>
                  <ul className="mt-3 list-disc space-y-1 pr-5 text-sm">
                    {stage.scan.findings.map((f) => <li key={f} className="text-bad">{f}</li>)}
                    {stage.scan.unknownColumns.length > 0 && <li>أعمدة غير مسموحة: {stage.scan.unknownColumns.join("، ")}</li>}
                    {stage.scan.missingColumns.length > 0 && <li>أعمدة مطلوبة مفقودة: <span className="num">{stage.scan.missingColumns.join(", ")}</span></li>}
                  </ul>
                  <p className="mt-3 text-sm text-muted">احذفي الأعمدة غير المطلوبة وأي بيانات تخص أفراداً، ثم أعيدي المحاولة باستخدام القالب.</p>
                  <button className="btn btn-outline mt-4" onClick={() => setStage({ k: "idle" })}>اختيار ملف آخر</button>
                </div>
              </div>
            </div>
          )}

          {stage.k === "ready" && (
            <div className="card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="font-bold">{stage.file}</h2>
                  <p className="mt-1 text-sm text-muted">
                    <span className="num">{stage.rows.length}</span> صف · اجتاز فحص الخصوصية في المتصفح
                  </p>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-outline" onClick={() => setStage({ k: "idle" })} disabled={busy}>إلغاء</button>
                  <button className="btn btn-primary" onClick={submit} disabled={busy || stage.issues.length > 0}>
                    {busy ? "جارٍ الإرسال…" : "إرسال للاعتماد"}
                  </button>
                </div>
              </div>

              {stage.issues.length > 0 ? (
                <div className="mt-4">
                  <Alert kind="error">
                    يوجد <span className="num">{stage.issues.length}</span> صف بها أخطاء. صحّحيها في الملف ثم ارفعيه من جديد.
                  </Alert>
                  <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto text-sm scroll-thin">
                    {stage.issues.slice(0, 100).map((i) => (
                      <li key={i.row} className="rounded-xl bg-surface-2 px-3 py-2">
                        <b>الصف <span className="num">{i.row + 1}</span>:</b> {i.messages.join("، ")}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="mt-4"><Alert kind="success">جميع الصفوف سليمة. ستُعاد كل الفحوص في الخادم قبل حفظها.</Alert></div>
              )}

              <div className="mt-4 overflow-x-auto rounded-xl border border-outline scroll-thin">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-surface-2 text-xs text-muted">
                    <tr>{["#", "المؤشر", "المنشأة", "الفترة", "البسط", "المقام", "القيمة"].map((h) => <th key={h} className="px-3 py-2 text-right font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="num">
                    {stage.rows.slice(0, 20).map((r, i) => (
                      <tr key={i} className="border-t border-outline">
                        <td className="px-3 py-2 text-muted">{i + 1}</td>
                        <td className="px-3 py-2">{String(r.kpi_code ?? "")}</td>
                        <td className="px-3 py-2">{String(r.org_code ?? "")}</td>
                        <td className="px-3 py-2">{String(r.period ?? "")}</td>
                        <td className="px-3 py-2">{String(r.numerator ?? "")}</td>
                        <td className="px-3 py-2">{String(r.denominator ?? "")}</td>
                        <td className="px-3 py-2">{String(r.value ?? "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {stage.rows.length > 20 && <p className="mt-2 text-xs text-muted">معاينة أول 20 صفاً.</p>}
            </div>
          )}

          {stage.k === "done" && (
            <div className="card p-5">
              {stage.result.status === "submitted" ? (
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-good" aria-hidden />
                  <div>
                    <h2 className="font-bold">أُرسلت الدفعة للاعتماد</h2>
                    <p className="mt-1 text-sm text-muted">لن تظهر الأرقام في لوحة القيادة حتى تُعتمد من صفحة «دفعات المؤشرات».</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link href="/batches" className="btn btn-primary">متابعة الدفعات</Link>
                      <button className="btn btn-outline" onClick={() => setStage({ k: "idle" })}>رفع ملف آخر</button>
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <Alert kind="error">
                    {stage.result.quarantined
                      ? `حجز الخادم الدفعة: ${(stage.result.findings ?? []).join("، ")}. لم تُخزّن أي صفوف.`
                      : `رفض الخادم الدفعة بسبب ${stage.result.error_count ?? stage.result.errors.length} صف به أخطاء.`}
                  </Alert>
                  <ul className="mt-3 max-h-60 space-y-1.5 overflow-y-auto text-sm">
                    {stage.result.errors.map((e) => (
                      <li key={e.row} className="rounded-xl bg-surface-2 px-3 py-2"><b>الصف <span className="num">{e.row + 1}</span>:</b> {e.messages.join("، ")}</li>
                    ))}
                  </ul>
                  <button className="btn btn-outline mt-4" onClick={() => setStage({ k: "idle" })}>المحاولة من جديد</button>
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="card p-5">
            <h2 className="font-semibold">القالب</h2>
            <p className="mt-1 text-sm text-muted">صف لكل مؤشر ومنشأة وشهر. مؤشرات النسب تحتاج البسط والمقام، والباقي يحتاج القيمة.</p>
            <button className="btn btn-tonal mt-4 w-full" onClick={downloadTemplate} disabled={!kpis.length}>
              <Download className="size-4" aria-hidden /> تنزيل القالب
            </button>
            <div className="mt-4 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed">
              <p className="num font-semibold" dir="ltr">kpi_code, org_code, period, numerator, denominator, value</p>
              <p className="mt-1 text-muted">الفترة بصيغة <span className="num">YYYY-MM</span>، مثل <span className="num">2026-11</span></p>
            </div>
          </div>
          <details className="card p-5">
            <summary className="cursor-pointer font-semibold">الرموز المعتمدة</summary>
            <p className="mt-3 text-xs font-semibold text-muted">المؤشرات</p>
            <ul className="mt-1 space-y-1 text-sm">
              {kpis.map((k) => <li key={k.code} className="flex justify-between gap-2"><span>{k.name}</span><code className="num text-xs">{k.code}</code></li>)}
            </ul>
            <p className="mt-4 text-xs font-semibold text-muted">المنشآت</p>
            <ul className="mt-1 space-y-1 text-sm">
              {hospitals.map((h) => <li key={h.code} className="flex justify-between gap-2"><span>{h.name}</span><code className="num text-xs">{h.code}</code></li>)}
            </ul>
          </details>
        </aside>
      </div>
      </>}
    </div>
  );
}
