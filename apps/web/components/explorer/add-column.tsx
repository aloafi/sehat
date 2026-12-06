"use client";

import { useMemo, useState } from "react";
import type { DsColumn } from "@/lib/types";
import type { Row } from "@/lib/cortex/profile";
import { toNum } from "@/lib/cortex/profile";
import { fmtNumber } from "@/lib/format";

type Mode = "math" | "rule" | "combine" | "constant" | "empty";
const OPS = [["+", "جمع"], ["-", "طرح"], ["*", "ضرب"], ["/", "قسمة"], ["%", "نسبة مئوية (أ ÷ ب × 100)"]] as const;
const CMP = [["=", "يساوي"], ["!=", "لا يساوي"], [">", "أكبر من"], ["<", "أصغر من"], [">=", "أكبر أو يساوي"], ["<=", "أصغر أو يساوي"], ["has", "يحتوي"]] as const;

export type NewColumn = { name: string; values: Record<string, string | number | null>; formula: string };

/** Builds a new column from existing ones. Every value is computed here, row by row — nothing is guessed. */
export function AddColumn({ rows, rowNos, columns, onAdd, onCancel, busy }: {
  rows: Row[]; rowNos: number[]; columns: DsColumn[]; onAdd: (c: NewColumn) => void; onCancel: () => void; busy?: boolean;
}) {
  const nums = columns.filter((c) => c.type === "number");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode>(nums.length >= 1 ? "math" : "rule");
  const [a, setA] = useState(nums[0]?.name ?? "");
  const [op, setOp] = useState<(typeof OPS)[number][0]>("/");
  const [b, setB] = useState(nums[1]?.name ?? "");
  const [bConst, setBConst] = useState("");
  const [rc, setRc] = useState(columns[0]?.name ?? "");
  const [cmp, setCmp] = useState<(typeof CMP)[number][0]>("=");
  const [rv, setRv] = useState("");
  const [yes, setYes] = useState("");
  const [no, setNo] = useState("");
  const [c1, setC1] = useState(columns[0]?.name ?? "");
  const [c2, setC2] = useState(columns[1]?.name ?? "");
  const [sep, setSep] = useState(" - ");
  const [constant, setConstant] = useState("");

  const compute = useMemo(() => (r: Row): string | number | null => {
    switch (mode) {
      case "math": {
        const x = toNum(r[a]);
        const y = b === "__const" ? toNum(bConst) : toNum(r[b]);
        if (x === null || y === null) return null;
        const v = op === "+" ? x + y : op === "-" ? x - y : op === "*" ? x * y : y === 0 ? null : op === "/" ? x / y : (x / y) * 100;
        return v === null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000;
      }
      case "rule": {
        const cell = r[rc];
        const cn = toNum(cell), vn = toNum(rv);
        const s = String(cell ?? "").trim(), t = rv.trim();
        const hit = cmp === "=" ? (cn !== null && vn !== null ? cn === vn : s === t)
          : cmp === "!=" ? (cn !== null && vn !== null ? cn !== vn : s !== t)
          : cmp === "has" ? s.toLowerCase().includes(t.toLowerCase())
          : cn === null || vn === null ? false
          : cmp === ">" ? cn > vn : cmp === "<" ? cn < vn : cmp === ">=" ? cn >= vn : cn <= vn;
        const out = hit ? yes : no;
        return out.trim() === "" ? null : toNum(out) ?? out;
      }
      case "combine": {
        const p = [r[c1], r[c2]].filter((x) => x !== null && x !== undefined && String(x).trim() !== "").map(String);
        return p.length ? p.join(sep) : null;
      }
      case "constant": return constant.trim() === "" ? null : toNum(constant) ?? constant;
      default: return null;
    }
  }, [mode, a, b, bConst, op, rc, cmp, rv, yes, no, c1, c2, sep, constant]);

  const formula =
    mode === "math" ? `${a} ${OPS.find((o) => o[0] === op)?.[1]} ${b === "__const" ? bConst : b}`
    : mode === "rule" ? `إذا ${rc} ${CMP.find((c) => c[0] === cmp)?.[1]} «${rv}» ← «${yes}» وإلا «${no}»`
    : mode === "combine" ? `${c1} + ${c2}` : mode === "constant" ? `قيمة ثابتة «${constant}»` : "عمود فارغ للتعبئة";
  const preview = rows.slice(0, 5).map(compute);
  const exists = columns.some((c) => c.name === name.trim());
  const ready = name.trim() && !exists && (mode !== "math" || (a && (b === "__const" ? toNum(bConst) !== null : b)));

  function add() {
    const values: Record<string, string | number | null> = {};
    rows.forEach((r, i) => { const v = compute(r); if (v !== null) values[String(rowNos[i] ?? i + 1)] = v; });
    onAdd({ name: name.trim(), values, formula });
  }

  const sel = (v: string, set: (x: string) => void, list: DsColumn[], extra?: React.ReactNode) => (
    <select className="field" value={v} onChange={(e) => set(e.target.value)}>{list.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}{extra}</select>
  );

  return (
    <div className="flex flex-col gap-4 text-sm">
      <label className="flex flex-col gap-1.5 font-medium">اسم العمود الجديد
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="مثال: نسبة الإنجاز، الحالة، المنطقة والإدارة" autoFocus />
        {exists && <span className="text-xs text-bad">يوجد عمود بهذا الاسم</span>}
      </label>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" role="radiogroup" aria-label="طريقة الحساب">
        {([["math", "حساب من أرقام"], ["rule", "شرط (إذا… فإن…)"], ["combine", "دمج عمودين"], ["constant", "قيمة ثابتة"], ["empty", "فارغ أعبّئه"]] as const).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
            className={`rounded-xl border px-2 py-2 text-xs ${mode === k ? "border-primary bg-primary-container font-medium text-on-primary-container" : "border-outline"}`}>{l}</button>
        ))}
      </div>

      {mode === "math" && (nums.length ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {sel(a, setA, nums)}
          <select className="field" value={op} onChange={(e) => setOp(e.target.value as typeof op)}>{OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {sel(b, setB, nums, <option value="__const">رقم ثابت…</option>)}
          {b === "__const" && <input className="field num sm:col-start-3" value={bConst} onChange={(e) => setBConst(e.target.value)} placeholder="مثال: 100" inputMode="decimal" />}
        </div>
      ) : <p className="text-xs text-bad">لا توجد أعمدة رقمية للحساب.</p>)}

      {mode === "rule" && (
        <div className="grid gap-2 sm:grid-cols-3">
          {sel(rc, setRc, columns)}
          <select className="field" value={cmp} onChange={(e) => setCmp(e.target.value as typeof cmp)}>{CMP.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input className="field" value={rv} onChange={(e) => setRv(e.target.value)} placeholder="القيمة" />
          <input className="field sm:col-span-3" value={yes} onChange={(e) => setYes(e.target.value)} placeholder="النتيجة إذا تحقق الشرط (مثال: متأخر)" />
          <input className="field sm:col-span-3" value={no} onChange={(e) => setNo(e.target.value)} placeholder="النتيجة إذا لم يتحقق (مثال: في الوقت)" />
        </div>
      )}

      {mode === "combine" && (
        <div className="grid gap-2 sm:grid-cols-3">
          {sel(c1, setC1, columns)}
          <input className="field" value={sep} onChange={(e) => setSep(e.target.value)} aria-label="الفاصل" />
          {sel(c2, setC2, columns)}
        </div>
      )}

      {mode === "constant" && <input className="field" value={constant} onChange={(e) => setConstant(e.target.value)} placeholder="القيمة لكل الصفوف" />}
      {mode === "empty" && <p className="text-xs text-muted">يُضاف العمود فارغاً، ثم تعبّئين خلاياه بالنقر المزدوج في الجدول.</p>}

      <div className="rounded-xl bg-surface-2 p-3">
        <p className="mb-1.5 text-xs font-medium">معاينة أول 5 صفوف · <span className="text-muted">{formula}</span></p>
        <div className="flex flex-wrap gap-1.5">
          {preview.map((v, i) => <span key={i} className="chip bg-surface-1 text-ink">{v === null ? <span className="text-muted">فارغ</span> : typeof v === "number" ? fmtNumber(v, Number.isInteger(v) ? 0 : 2) : v}</span>)}
        </div>
      </div>

      <div className="flex gap-2">
        <button className="btn btn-outline flex-1" onClick={onCancel} disabled={busy}>إلغاء</button>
        <button className="btn btn-primary flex-1" onClick={add} disabled={busy || !ready}>{busy ? "جارٍ…" : "إضافة العمود"}</button>
      </div>
    </div>
  );
}
