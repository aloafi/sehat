"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileSpreadsheet, ShieldAlert, Sparkles, UploadCloud, Wand2 } from "lucide-react";
import { AiError, api } from "@/lib/api";
import { applyPlan, detectTables, parseWorkbook, toDataset, type DetectedTable, type GuessType, type Parsed } from "@/lib/ingest";
import { TablesOverview } from "./tables-overview";
import { CleanPanel } from "./clean-panel";
import { applyOps, type CleanOp } from "@/lib/clean";
import type { CleanPlan } from "@/lib/types";
import { Alert } from "./ui";

const typeName: Record<GuessType, string> = { number: "رقم", date: "تاريخ", category: "تصنيف", text: "نص", empty: "فارغ" };
const typeCls: Record<GuessType, string> = {
  number: "bg-primary-container text-on-primary-container",
  date: "bg-warn-bg text-warn",
  category: "bg-good-bg text-good",
  text: "bg-surface-2 text-muted",
  empty: "bg-surface-2 text-muted",
};

type State =
  | { k: "idle" }
  | { k: "tables"; file: string; tables: DetectedTable[] }
  | { k: "blocked"; file: string; findings: string[] }
  | { k: "ready"; file: string; sheet: string; base: Parsed; planned: Parsed; ops: CleanOp[]; auto: string[]; plan: CleanPlan | null; changes: string[]; columns: string[]; rows: Record<string, string | number | null>[]; types: Record<string, GuessType> }
  | { k: "done"; id?: string; findings?: string[]; ok: boolean };

export function DatasetUpload() {
  const [st, setSt] = useState<State>({ k: "idle" });
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [folder, setFolder] = useState("");
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const [aiState, setAiState] = useState<"idle" | "busy" | "off" | "error">("idle");

  async function handle(file: File) {
    setError(null);
    setBusy(true);
    try {
      const sheets = await parseWorkbook(file);
      const tables = detectTables(sheets);
      if (!tables.length) throw new Error("لم أجد جدولاً فيه صف عناوين وصفوف بيانات في أي ورقة من الملف");
      if (tables.length > 1) setSt({ k: "tables", file: file.name, tables });
      else pickTable(file.name, tables[0]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const opsRef = useRef<CleanOp[]>([]);
  function build(file: string, sheet: string, base: Parsed, auto: string[], plan: CleanPlan | null, ops: CleanOp[] = opsRef.current) {
    opsRef.current = ops;
    const { parsed: planned, changes } = plan ? applyPlan(base, plan) : { parsed: base, changes: [] as string[] };
    const ds = toDataset(applyOps(planned, ops));
    if (!ds.rows.length) throw new Error("لا توجد صفوف بيانات بعد التنظيف");
    if (ds.rows.length > 10000) throw new Error("الحد الأقصى 10,000 صف");
    if (ds.columns.length > 50) throw new Error("الحد الأقصى 50 عموداً");
    setSt({ k: "ready", file, sheet, base, planned, ops, auto, plan, changes, ...ds });
  }

  function pickTable(file: string, t: DetectedTable) {
    opsRef.current = [];
    try {
      if (t.findings.length) return setSt({ k: "blocked", file, findings: t.findings });
      const auto = [
        `الورقة «${t.sheet}» · النطاق ${t.range} · صف العناوين ${t.headerRow}`,
        ...(t.droppedTotals ? [`حُذف ${t.droppedTotals} صف إجمالي تلقائياً حتى لا تتضاعف الأرقام`] : []),
        ...(t.emptyColumns.length ? [`أعمدة فارغة: ${t.emptyColumns.join("، ")}`] : []),
      ];
      const stem = file.replace(/\.(xlsx|csv)$/i, "");
      setName((/^(csv|sheet\s*\d*|ورقة\s*\d*)$/i.test(t.name) ? stem : t.name).slice(0, 120));
      setFolder(stem.slice(0, 120));
      setDesc("");
      build(file, t.sheet, t.parsed, auto, null);
      organize(file, t.sheet, t.parsed, auto);
    } catch (e) { setError((e as Error).message); }
  }

  async function organize(file: string, sheet: string, base: Parsed, auto: string[]) {
    setAiState("busy");
    try {
      const sample = base.rows.slice(0, 12).map((r) => Object.fromEntries(base.headers.map((h, i) => [h, r[i] instanceof Date ? (Number.isNaN((r[i] as Date).getTime()) ? null : (r[i] as Date).toISOString().slice(0, 10)) : r[i]])));
      const { plan } = await api.aiOrganize(sheet, base.headers, sample);
      build(file, sheet, base, auto, plan);
      if (plan.dataset_name) setName(plan.dataset_name.slice(0, 120));
      if (plan.description) setDesc(plan.description.slice(0, 600));
      setAiState("idle");
    } catch (e) {
      setAiState((e as AiError).code === "ai_not_configured" ? "off" : "error");
    }
  }

  async function submit() {
    if (st.k !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.submitDataset(name.trim(), desc.trim(), st.file, st.columns, st.rows, folder.trim() || undefined, st.sheet);
      setSt(r.quarantined ? { k: "done", ok: false, findings: r.findings } : { k: "done", ok: true, id: r.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error && <Alert kind="error" onClose={() => setError(null)}>{error}</Alert>}

      {st.k === "idle" && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) handle(f); }}
          className={`card flex flex-col items-center justify-center border-2 border-dashed px-6 py-14 text-center transition ${drag ? "border-primary bg-primary-container/40" : "border-outline-strong"}`}
        >
          <UploadCloud className="size-10 text-primary" aria-hidden />
          <p className="mt-3 font-semibold">ارفعي أي جدول بيانات</p>
          <p className="mt-1 max-w-md text-sm text-muted">يقرأ النظام كل أوراق الملف ويفصل كل جدول فيها، ويتعرّف على صف العناوين ونوع كل عمود.</p>
          <p className="mt-1 text-xs text-muted">‎.xlsx‎ أو ‎.csv‎ · حتى 5 ميجابايت · حتى 10,000 صف و50 عموداً</p>
          <button className="btn btn-primary mt-5" onClick={() => input.current?.click()} disabled={busy}>
            <FileSpreadsheet className="size-4" aria-hidden /> {busy ? "جارٍ الفحص…" : "اختيار ملف"}
          </button>
          <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && handle(e.target.files[0])} />
        </div>
      )}

      {st.k === "tables" && (
        <TablesOverview file={st.file} tables={st.tables} onReview={(t) => pickTable(st.file, t)} onCancel={() => setSt({ k: "idle" })} />
      )}

      {st.k === "blocked" && (
        <div className="card p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 size-6 shrink-0 text-bad" aria-hidden />
            <div>
              <h2 className="font-bold">أُوقف الرفع — لم يُرسل أي شيء</h2>
              <p className="mt-1 text-sm text-muted">يبدو أن «{st.file}» يحتوي بيانات تخص أفراداً:</p>
              <ul className="mt-2 list-disc space-y-1 pr-5 text-sm text-bad">{st.findings.map((f) => <li key={f}>{f}</li>)}</ul>
              <p className="mt-3 text-sm text-muted">احذفي هذه الأعمدة أو اجمعي البيانات (مثلاً حسب القسم والشهر) ثم أعيدي الرفع.</p>
              <button className="btn btn-outline mt-4" onClick={() => setSt({ k: "idle" })}>اختيار ملف آخر</button>
            </div>
          </div>
        </div>
      )}

      {st.k === "ready" && (
        <div className="card p-5">
          <div className="mb-5 rounded-2xl bg-surface-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-medium"><Wand2 className="size-4 text-primary" aria-hidden /> تنظيم الجدول</p>
              {aiState === "busy" ? (
                <span className="chip bg-primary-container text-on-primary-container"><Sparkles className="size-3 animate-pulse" aria-hidden /> الذكاء الاصطناعي ينظّم الجدول…</span>
              ) : st.plan ? (
                <button className="btn btn-outline min-h-8 px-3 text-xs" onClick={() => build(st.file, st.sheet, st.base, st.auto, null)}>تراجع عن تنظيم الذكاء الاصطناعي</button>
              ) : (
                <button className="btn btn-tonal min-h-8 px-3 text-xs" onClick={() => organize(st.file, st.sheet, st.base, st.auto)}><Sparkles className="size-3.5" aria-hidden /> نظّميه بالذكاء الاصطناعي</button>
              )}
            </div>
            <ul className="mt-2 list-disc space-y-0.5 pr-5 text-sm text-muted">
              {st.auto.map((c) => <li key={c}>{c}</li>)}
              {st.changes.map((c) => <li key={c} className="text-ink">{c}</li>)}
              {(st.plan?.notes ?? []).slice(0, 3).map((c) => <li key={c}>{c}</li>)}
            </ul>
            {aiState === "off" && <p className="mt-2 text-xs text-muted">التنظيم الذكي يعمل بعد تفعيل مفتاح الذكاء الاصطناعي؛ طُبّق التنظيم التلقائي فقط.</p>}
            {aiState === "error" && <p className="mt-2 text-xs text-bad">تعذّر التنظيم الذكي؛ يمكنك المتابعة بالتنظيم التلقائي.</p>}
          </div>
          <CleanPanel parsed={st.planned} ops={st.ops} onOps={(ops) => { try { build(st.file, st.sheet, st.base, st.auto, st.plan, ops); } catch (e) { setError((e as Error).message); } }} />
          <div className="grid gap-4 md:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              المجلد
              <input className="field" value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={120} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              اسم مجموعة البيانات
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              وصف مختصر (يساعد الذكاء الاصطناعي على الفهم)
              <input className="field" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={600} placeholder="مثال: عدد العمليات الجراحية شهرياً لكل تخصص" />
            </label>
          </div>

          <p className="mt-5 mb-2 text-sm font-semibold">الأعمدة المكتشفة (<span className="num">{st.columns.length}</span>) · الصفوف <span className="num">{st.rows.length}</span></p>
          <div className="flex flex-wrap gap-2">
            {st.columns.map((c) => (
              <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-1 py-1 pr-3 pl-1 text-sm">
                {c}
                <span className={`chip ${typeCls[st.types[c]]}`}>{typeName[st.types[c]]}</span>
              </span>
            ))}
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-outline scroll-thin">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="bg-surface-2 text-xs text-muted">
                <tr>{st.columns.map((c) => <th key={c} className="px-3 py-2 text-right font-semibold whitespace-nowrap">{c}</th>)}</tr>
              </thead>
              <tbody>
                {st.rows.slice(0, 8).map((r, i) => (
                  <tr key={i} className="border-t border-outline">
                    {st.columns.map((c) => <td key={c} className="px-3 py-2 whitespace-nowrap">{String(r[c] ?? "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={attest} onChange={(e) => setAttest(e.target.checked)} />
            <span>أؤكد أن الملف <b>بيانات مجمّعة</b> ولا يحتوي سجلات مرضى أو موظفين أفراد، ولا أسماء أو أرقام هويات أو وسائل تواصل.</span>
          </label>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button className="btn btn-outline" onClick={() => setSt({ k: "idle" })} disabled={busy}>إلغاء</button>
            <button className="btn btn-primary" onClick={submit} disabled={busy || !attest || !name.trim()}>{busy ? "جارٍ الإرسال…" : "إرسال للاعتماد"}</button>
          </div>
        </div>
      )}

      {st.k === "done" && (
        <div className="card p-5">
          {st.ok ? (
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-good" aria-hidden />
              <div>
                <h2 className="font-bold">أُرسلت البيانات للاعتماد</h2>
                <p className="mt-1 text-sm text-muted">تظهر للتنفيذيين بعد اعتمادها من صفحة «البيانات». يمكنك معاينتها الآن.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {st.id && <Link href={`/data/view?id=${st.id}`} className="btn btn-primary">معاينة العرض</Link>}
                  {st.id && <Link href={`/explorer?id=${st.id}&build=1`} className="btn btn-tonal">ابنِ لوحة منها تلقائياً</Link>}
                  <button className="btn btn-outline" onClick={() => { setSt({ k: "idle" }); setAttest(false); setDesc(""); }}>رفع ملف آخر</button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <Alert kind="error">حجز الخادم الملف: {(st.findings ?? []).join("، ")}. لم يُخزَّن أي شيء.</Alert>
              <button className="btn btn-outline mt-4" onClick={() => setSt({ k: "idle" })}>المحاولة من جديد</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
