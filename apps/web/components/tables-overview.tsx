"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, FolderOpen, Layers, ShieldAlert, Table2, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { mergeTables, toDataset, type DetectedTable, type GuessType } from "@/lib/ingest";
import { Alert } from "./ui";

const typeName: Record<GuessType, string> = { number: "رقم", date: "تاريخ", category: "تصنيف", text: "نص", empty: "فارغ" };
const typeCls: Record<GuessType, string> = {
  number: "bg-primary-container text-on-primary-container",
  date: "bg-warn-bg text-warn",
  category: "bg-good-bg text-good",
  text: "bg-surface-2 text-muted",
  empty: "bg-surface-2 text-muted",
};

type Result = { name: string; id?: string; error?: string };
type Unit = { key: string; name: string; desc: string; sheet?: string; columns: string[]; rows: Record<string, unknown>[] };

/** All tables found in a workbook: each sheet and each separate table inside a sheet becomes its own dataset. */
export function TablesOverview({ file, tables, onReview, onCancel }: {
  file: string; tables: DetectedTable[]; onReview: (t: DetectedTable) => void; onCancel: () => void;
}) {
  const stem = file.replace(/\.(xlsx|csv)$/i, "");
  const usable = (t: DetectedTable) => !t.findings.length;
  const [sel, setSel] = useState<Record<string, boolean>>(() => Object.fromEntries(tables.map((t) => [t.id, usable(t) && t.numericFilled > 0])));
  const generic = (n: string) => /^(csv|sheet\s*\d*|ورقة\s*\d*)$/i.test(n.trim());
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(tables.map((t) => [t.id, (generic(t.name) ? stem : t.name).slice(0, 120)])));
  const [folder, setFolder] = useState(stem.slice(0, 120));
  const groups = useMemo(() => {
    const g = new Map<string, DetectedTable[]>();
    for (const t of tables) if (usable(t)) g.set(t.signature, [...(g.get(t.signature) ?? []), t]);
    return [...g.entries()].filter(([, v]) => v.length > 1);
  }, [tables]);
  const [merge, setMerge] = useState<Record<string, boolean>>({});
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const units = useMemo(() => {
    const out: Unit[] = [];
    const merged = new Set<string>();
    for (const [sig, ts] of groups) {
      const chosen = ts.filter((t) => sel[t.id]);
      if (!merge[sig] || chosen.length < 2) continue;
      const ds = toDataset(mergeTables(chosen));
      chosen.forEach((t) => merged.add(t.id));
      out.push({ key: sig, name: `مدمج: ${chosen.map((t) => t.sheet).join(" + ")}`.slice(0, 120), desc: `دُمجت من الأوراق: ${chosen.map((t) => t.sheet).join("، ")}. عمود «المصدر» يبيّن أصل كل صف.`, columns: ds.columns, rows: ds.rows });
    }
    for (const t of tables) {
      if (!sel[t.id] || merged.has(t.id)) continue;
      out.push({ key: t.id, name: (names[t.id] || t.name).trim(), desc: `من ملف «${file}» · الورقة «${t.sheet}» · النطاق ${t.range}`, sheet: t.sheet, columns: t.columns, rows: t.rows });
    }
    return out;
  }, [groups, merge, sel, names, tables, stem, file]);

  async function importAll() {
    setBusy(true); setError(null); setProgress(0);
    const res: Result[] = [];
    for (const u of units) {
      try {
        if (!u.name) throw new Error("الاسم مطلوب");
        if (u.rows.length > 10000) throw new Error("أكثر من 10,000 صف");
        if (u.columns.length > 50) throw new Error("أكثر من 50 عموداً");
        if (!folder.trim()) throw new Error("اسم المجلد مطلوب");
        const r = await api.submitDataset(u.name, u.desc, file, u.columns, u.rows, folder.trim(), u.sheet);
        res.push(r.quarantined ? { name: u.name, error: `حجزه الخادم: ${(r.findings ?? []).join("، ")}` } : { name: u.name, id: r.id });
      } catch (e) {
        res.push({ name: u.name, error: (e as Error).message });
      }
      setProgress(res.length);
    }
    setResults(res);
    setBusy(false);
  }

  if (results) {
    const ok = results.filter((r) => r.id).length;
    return (
      <div className="card p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-good" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">أُرسلت <span className="num">{ok}</span> من <span className="num">{results.length}</span> مجموعات بيانات للاعتماد</h2>
            <p className="mt-1 text-sm text-muted">كل جدول صار مجموعة بيانات مستقلة. تظهر للتنفيذيين بعد اعتمادها — ويمكنك اعتماد المجلد كاملاً من صفحة «البيانات».</p>
            <ul className="mt-4 divide-y divide-outline rounded-xl border border-outline">
              {results.map((r) => (
                <li key={r.name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    {r.id ? <CheckCircle2 className="size-4 text-good" aria-hidden /> : <XCircle className="size-4 text-bad" aria-hidden />} {r.name}
                  </span>
                  {r.id ? (
                    <span className="flex gap-2">
                      <Link href={`/data/view?id=${r.id}`} className="btn btn-outline min-h-8 px-3 text-xs">معاينة</Link>
                      <Link href={`/explorer?id=${r.id}&build=1`} className="btn btn-primary min-h-8 px-3 text-xs">ابنِ لوحة</Link>
                    </span>
                  ) : <span className="text-xs text-bad">{r.error}</span>}
                </li>
              ))}
            </ul>
            <button className="btn btn-outline mt-4" onClick={onCancel}>رفع ملف آخر</button>
          </div>
        </div>
      </div>
    );
  }

  const sheetsCount = new Set(tables.map((t) => t.sheet)).size;
  return (
    <div className="card p-5">
      {error && <Alert kind="error" onClose={() => setError(null)}>{error}</Alert>}
      <h2 className="flex items-center gap-2 font-medium"><Layers className="size-5 text-primary" aria-hidden />
        وجدتُ <span className="num">{tables.length}</span> جداول في <span className="num">{sheetsCount}</span> {sheetsCount > 1 ? "أوراق" : "ورقة"}
      </h2>
      <p className="mt-1 text-sm text-muted">كل جدول يُحفظ كمجموعة بيانات مستقلة. اختاري الجداول، وعدّلي أسماءها، أو افتحي أي جدول لمراجعته وتنظيمه بالذكاء الاصطناعي قبل الإرسال.</p>

      <label className="mt-4 flex flex-col gap-1.5 rounded-2xl bg-surface-2 p-4 text-sm font-medium">
        <span className="flex items-center gap-2"><FolderOpen className="size-4 text-primary" aria-hidden /> المجلد الذي تُحفظ فيه جداول هذا الملف</span>
        <input className="field" value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={120} />
        <span className="text-xs font-normal text-muted">كل جدول يظهر داخل هذا المجلد باسمه، فلا تختلط جداول الملفات المختلفة.</span>
      </label>

      {groups.map(([sig, ts]) => (
        <label key={sig} className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-primary-container/40 p-4 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={!!merge[sig]} onChange={(e) => setMerge({ ...merge, [sig]: e.target.checked })} />
          <span>
            <b>{ts.length} جداول لها نفس الأعمدة</b> ({ts.map((t) => t.sheet).join("، ")}). ادمجيها في مجموعة واحدة مع عمود «المصدر»، لتُقارن في رسم واحد.
          </span>
        </label>
      ))}

      <ul className="mt-4 flex flex-col gap-3">
        {tables.map((t) => {
          const blocked = t.findings.length > 0;
          const noNumbers = t.numericFilled === 0;
          return (
            <li key={t.id} className={`rounded-2xl border p-4 ${sel[t.id] ? "border-primary" : "border-outline"}`}>
              <div className="flex items-start gap-3">
                <input type="checkbox" aria-label={`استيراد ${t.name}`} className="mt-2 size-4 accent-[var(--primary)]" disabled={blocked}
                  checked={!!sel[t.id]} onChange={(e) => setSel({ ...sel, [t.id]: e.target.checked })} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Table2 className="size-4 text-primary" aria-hidden />
                    <span>الورقة «{t.sheet}»</span><span>·</span><span dir="ltr" className="num">{t.range}</span><span>·</span>
                    <span><span className="num">{t.rows.length}</span> صف</span><span>·</span><span><span className="num">{t.columns.length}</span> عمود</span>
                    {t.droppedTotals > 0 && <span className="chip bg-surface-2 text-muted">حُذف {t.droppedTotals} صف إجمالي</span>}
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                    <span className="shrink-0">الاسم داخل المجلد</span>
                    <input className="field w-full text-sm text-ink" value={names[t.id] ?? ""} maxLength={120} disabled={blocked}
                      onChange={(e) => setNames({ ...names, [t.id]: e.target.value })} aria-label="اسم مجموعة البيانات" />
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {t.columns.slice(0, 12).map((c) => (
                      <span key={c} className="inline-flex items-center gap-1 rounded-full border border-outline py-0.5 pr-2.5 pl-1 text-xs">
                        {c}<span className={`chip ${typeCls[t.types[c]]}`}>{typeName[t.types[c]]}</span>
                      </span>
                    ))}
                    {t.columns.length > 12 && <span className="text-xs text-muted">+{t.columns.length - 12}</span>}
                  </div>
                  {blocked && <p className="mt-2 flex items-center gap-1.5 text-xs text-bad"><ShieldAlert className="size-4" aria-hidden /> لا يمكن رفعه: {t.findings.join("، ")}</p>}
                  {!blocked && <div className="mt-3 flex justify-end"><button className="btn btn-outline min-h-8 px-3 text-xs" onClick={() => onReview(t)} disabled={busy}>مراجعة وتنظيم بالذكاء الاصطناعي</button></div>}
                  {!blocked && noNumbers && <p className="mt-2 flex items-start gap-1.5 text-xs text-warn"><AlertTriangle className="size-4" aria-hidden /> لا يحتوي أرقاماً{t.emptyColumns.length ? ` (الأعمدة ${t.emptyColumns.join("، ")} فارغة)` : ""}، فلن تُبنى منه رسوم. غير محدد افتراضياً.</p>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={attest} onChange={(e) => setAttest(e.target.checked)} />
        <span>أؤكد أن الجداول المحددة <b>بيانات مجمّعة</b> ولا تحتوي سجلات مرضى أو موظفين أفراد، ولا أسماء أو أرقام هويات أو وسائل تواصل.</span>
      </label>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {busy && <span className="text-sm text-muted">جارٍ الإرسال <span className="num">{progress}</span>/<span className="num">{units.length}</span>…</span>}
        <button className="btn btn-outline" onClick={onCancel} disabled={busy}>إلغاء</button>
        <button className="btn btn-primary" onClick={importAll} disabled={busy || !attest || !units.length}>
          إرسال {units.length > 1 ? <><span className="num">{units.length}</span> مجموعات</> : "مجموعة واحدة"} للاعتماد
        </button>
      </div>
    </div>
  );
}
