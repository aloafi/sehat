"use client";

import { useMemo, useState } from "react";
import { Brush, Undo2, X } from "lucide-react";
import { applyOps, describeOp, suggest, type CleanOp } from "@/lib/clean";
import type { Parsed } from "@/lib/ingest";

/** Clean-up before sending: one-click fixes found in the cells, plus manual tools per column. */
export function CleanPanel({ parsed, ops, onOps }: { parsed: Parsed; ops: CleanOp[]; onOps: (o: CleanOp[]) => void }) {
  const current = useMemo(() => applyOps(parsed, ops), [parsed, ops]);
  const tips = useMemo(() => suggest(current), [current]);
  const [col, setCol] = useState("");
  const [rename, setRename] = useState("");
  const [fill, setFill] = useState("");
  const [dropVal, setDropVal] = useState("");
  const add = (op: CleanOp) => onOps([...ops, op]);
  const c = current.headers.includes(col) ? col : "";

  return (
    <div className="mb-5 rounded-2xl border border-outline p-4">
      <p className="flex items-center gap-2 font-medium"><Brush className="size-4 text-primary" aria-hidden /> تنظيف البيانات</p>

      {tips.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1.5">
          {tips.map((t) => (
            <li key={JSON.stringify(t.op)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warn-bg/60 px-3 py-2 text-sm">
              <span><b>{t.label}</b> <span className="text-xs text-muted">· {t.detail}</span></span>
              <button className="btn btn-primary min-h-8 px-3 text-xs" onClick={() => add(t.op)}>طبّقي</button>
            </li>
          ))}
          {tips.length > 1 && <li className="flex justify-end"><button className="btn btn-tonal min-h-8 px-3 text-xs" onClick={() => onOps([...ops, ...tips.map((t) => t.op)])}>طبّقي كل الإصلاحات</button></li>}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-good">لا توجد مشكلات ظاهرة في الخلايا.</p>
      )}

      <details className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">
        <summary className="cursor-pointer font-medium">أدوات يدوية لعمود</summary>
        <div className="mt-3 flex flex-col gap-2">
          <select className="field" value={c} onChange={(e) => { setCol(e.target.value); setRename(e.target.value); }} aria-label="العمود">
            <option value="">اختاري عموداً…</option>
            {current.headers.map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
          {c && (
            <>
              <div className="flex gap-2">
                <input className="field flex-1" value={rename} onChange={(e) => setRename(e.target.value)} aria-label="الاسم الجديد" maxLength={60} />
                <button className="btn btn-outline min-h-10 text-xs" disabled={!rename.trim() || rename === c} onClick={() => { add({ k: "rename", col: c, to: rename }); setCol(rename.trim()); }}>إعادة تسمية</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className="btn btn-outline min-h-8 px-3 text-xs" onClick={() => add({ k: "to_number", col: c })}>اقرئيه كأرقام</button>
                <button className="btn btn-outline min-h-8 px-3 text-xs" onClick={() => add({ k: "to_date", col: c })}>اقرئيه كتواريخ</button>
                <button className="btn btn-danger min-h-8 px-3 text-xs" onClick={() => { add({ k: "drop_col", col: c }); setCol(""); }}>احذفي العمود</button>
              </div>
              <div className="flex gap-2">
                <input className="field flex-1" value={fill} onChange={(e) => setFill(e.target.value)} placeholder="قيمة للخلايا الفارغة" aria-label="تعبئة الفراغات" />
                <button className="btn btn-outline min-h-10 text-xs" disabled={!fill.trim()} onClick={() => { add({ k: "fill", col: c, value: fill }); setFill(""); }}>عبّئي الفراغات</button>
              </div>
              <div className="flex gap-2">
                <input className="field flex-1" value={dropVal} onChange={(e) => setDropVal(e.target.value)} placeholder="مثال: ملاحظات أو المجموع" aria-label="حذف الصفوف بقيمة" />
                <button className="btn btn-outline min-h-10 text-xs" disabled={!dropVal.trim()} onClick={() => { add({ k: "drop_rows_eq", col: c, value: dropVal }); setDropVal(""); }}>احذفي الصفوف بهذه القيمة</button>
              </div>
            </>
          )}
        </div>
      </details>

      {ops.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">طُبّق:</span>
          {ops.map((o, i) => (
            <span key={i} className="chip bg-good-bg text-good">
              {describeOp(o)}
              <button onClick={() => onOps(ops.filter((_, k) => k !== i))} aria-label="إلغاء هذه الخطوة" className="rounded-full hover:text-bad"><X className="size-3" /></button>
            </span>
          ))}
          <button className="btn btn-outline min-h-7 px-2 text-xs" onClick={() => onOps(ops.slice(0, -1))}><Undo2 className="size-3" aria-hidden /> تراجع</button>
        </div>
      )}
    </div>
  );
}
