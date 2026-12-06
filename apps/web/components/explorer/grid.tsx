"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3, Search, X } from "lucide-react";
import type { ColumnProfile, Row } from "@/lib/cortex/profile";
import { toNum } from "@/lib/cortex/profile";
import { fmtNumber } from "@/lib/format";

type Sort = { col: string; dir: "asc" | "desc" } | null;

/** "10-20", ">5", "<=3", "=7" or plain text (contains). */
function matches(v: unknown, f: string, numeric: boolean) {
  const q = f.trim();
  if (!q) return true;
  if (numeric) {
    const n = toNum(v);
    const range = q.match(/^(-?[\d.]+)\s*[-–]\s*(-?[\d.]+)$/);
    if (range) return n !== null && n >= Number(range[1]) && n <= Number(range[2]);
    const op = q.match(/^(>=|<=|>|<|=)\s*(-?[\d.]+)$/);
    if (op) {
      if (n === null) return false;
      const x = Number(op[2]);
      return op[1] === ">" ? n > x : op[1] === "<" ? n < x : op[1] === ">=" ? n >= x : op[1] === "<=" ? n <= x : n === x;
    }
  }
  return String(v ?? "").toLowerCase().includes(q.toLowerCase());
}

export type GridEdit = {
  rowNos: number[];
  picked: Set<number>;
  onPick: (rowNos: number[], on: boolean) => void;
  onCell: (rowNo: number, col: string, value: string) => void;
};

export function DataGrid({ rows, columns, selected, onSelect, edit }: { rows: Row[]; columns: ColumnProfile[]; selected?: string; onSelect: (c: string) => void; edit?: GridEdit }) {
  const [cell, setCell] = useState<{ r: number; c: string; v: string } | null>(null);
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<Sort>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(50);
  const [showCols, setShowCols] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const visible = columns.filter((c) => !hidden.has(c.name));
  const out = useMemo(() => {
    let r = rows.map((row, i) => ({ row, i }));
    if (q.trim()) r = r.filter(({ row }) => columns.some((c) => matches(row[c.name], q, false)));
    for (const [k, f] of Object.entries(filters)) if (f.trim()) {
      const num = columns.find((c) => c.name === k)?.physical === "number";
      r = r.filter(({ row }) => matches(row[k], f, num));
    }
    if (sort) {
      const num = columns.find((c) => c.name === sort.col)?.physical === "number";
      r = [...r].sort((a, b) => {
        const x = a.row[sort.col], y = b.row[sort.col];
        if (x == null || x === "") return 1;
        if (y == null || y === "") return -1;
        const c = num ? (toNum(x) ?? 0) - (toNum(y) ?? 0) : String(x).localeCompare(String(y), "ar");
        return sort.dir === "asc" ? c : -c;
      });
    }
    return r;
  }, [rows, columns, q, filters, sort]);
  const pages = Math.max(1, Math.ceil(out.length / size));
  const cur = Math.min(page, pages - 1);
  const slice = out.slice(cur * size, cur * size + size);

  const rn = (i: number) => edit?.rowNos[i] ?? i + 1;
  const allMatched = out.map(({ i }) => rn(i));
  const allPicked = !!edit && allMatched.length > 0 && allMatched.every((n) => edit.picked.has(n));
  const toggleSort = (c: string) => setSort((s) => (!s || s.col !== c ? { col: c, dir: "desc" } : s.dir === "desc" ? { col: c, dir: "asc" } : null));

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input className="field pr-9" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="بحث في كل الأعمدة" aria-label="بحث" />
        </div>
        <button className={`btn ${showFilters ? "btn-tonal" : "btn-outline"}`} onClick={() => setShowFilters((x) => !x)}>تصفية الأعمدة</button>
        <div className="relative">
          <button className="btn btn-outline" onClick={() => setShowCols((x) => !x)} aria-expanded={showCols}><Columns3 className="size-4" aria-hidden /> الأعمدة</button>
          {showCols && (
            <div className="card absolute left-0 z-20 mt-1 max-h-72 w-64 overflow-y-auto p-2 shadow-lg scroll-thin">
              {columns.map((c) => (
                <label key={c.name} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                  <input type="checkbox" className="accent-[var(--primary)]" checked={!hidden.has(c.name)}
                    onChange={() => setHidden((h) => { const n = new Set(h); if (n.has(c.name)) n.delete(c.name); else n.add(c.name); return n; })} />
                  <span className="truncate">{c.display}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        {(q || Object.values(filters).some(Boolean) || sort) && (
          <button className="btn btn-outline" onClick={() => { setQ(""); setFilters({}); setSort(null); setPage(0); }}><X className="size-4" aria-hidden /> مسح</button>
        )}
      </div>
      {showFilters && <p className="mb-2 text-xs text-muted">للأعمدة الرقمية: <span className="num">&gt;100</span> أو <span className="num">10-20</span>؛ وللنصوص: جزء من الكلمة.</p>}

      <div className="max-h-[65dvh] overflow-auto rounded-xl border border-outline bg-surface-1 scroll-thin">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-surface-2 text-xs">
            <tr>
              {edit && (
                <th className="w-10 px-2 py-2">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={allPicked} aria-label="تحديد كل الصفوف المطابقة"
                    onChange={(e) => edit.onPick(allMatched, e.target.checked)} title="تحديد كل الصفوف المطابقة للبحث والتصفية" />
                </th>
              )}
              <th className="w-12 px-2 py-2 text-right font-medium text-muted">#</th>
              {visible.map((c) => (
                <th key={c.name} className={`border-r border-outline px-3 py-2 text-right font-medium whitespace-nowrap ${selected === c.name ? "bg-primary-container text-on-primary-container" : ""}`}>
                  <div className="flex items-center gap-1">
                    <button className="hover:underline" onClick={() => onSelect(c.name)} title="عرض ذكاء العمود">{c.display}</button>
                    <button onClick={() => toggleSort(c.name)} aria-label={`ترتيب ${c.display}`} className="rounded p-0.5 text-muted hover:bg-surface-3">
                      {sort?.col === c.name ? (sort.dir === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />) : <ArrowUpDown className="size-3.5 opacity-50" />}
                    </button>
                  </div>
                  <span className="block text-[0.65rem] font-normal text-muted">{c.semantic.label}</span>
                  {showFilters && (
                    <input value={filters[c.name] ?? ""} onChange={(e) => { setFilters((f) => ({ ...f, [c.name]: e.target.value })); setPage(0); }}
                      className="mt-1 w-full min-w-24 rounded-md border border-outline-strong bg-surface-1 px-2 py-1 text-xs font-normal" aria-label={`تصفية ${c.display}`} />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map(({ row, i }) => (
              <tr key={i} className={`border-t border-outline hover:bg-surface-2/60 ${edit?.picked.has(rn(i)) ? "bg-bad-bg/50" : ""}`}>
                {edit && (
                  <td className="px-2 py-1.5">
                    <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={edit.picked.has(rn(i))} aria-label={`تحديد الصف ${i + 1}`}
                      onChange={(e) => edit.onPick([rn(i)], e.target.checked)} />
                  </td>
                )}
                <td className="num px-2 py-1.5 text-xs text-muted">{i + 1}</td>
                {visible.map((c) => {
                  const v = row[c.name];
                  const empty = v === null || v === undefined || v === "";
                  return (
                    <td key={c.name} className={`border-r border-outline px-3 py-1.5 whitespace-nowrap ${c.physical === "number" ? "num text-right" : ""} ${selected === c.name ? "bg-primary-container/30" : ""} ${edit ? "cursor-text" : ""}`}
                      onDoubleClick={() => edit && setCell({ r: rn(i), c: c.name, v: empty ? "" : String(v) })} title={edit ? "انقري مرتين للتعديل" : undefined}>
                      {cell && cell.r === rn(i) && cell.c === c.name ? (
                        <input autoFocus className="w-full min-w-20 rounded-md border border-primary bg-surface-1 px-1.5 py-0.5 text-sm" value={cell.v}
                          onChange={(e) => setCell({ ...cell, v: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Enter") { edit?.onCell(cell.r, cell.c, cell.v); setCell(null); } if (e.key === "Escape") setCell(null); }}
                          onBlur={() => setCell(null)} aria-label={`تعديل ${c.display}`} />
                      ) : empty ? <span className="text-xs text-bad/70">فارغ</span> : c.physical === "number" ? fmtNumber(toNum(v), Number.isInteger(toNum(v)) ? 0 : 2) : String(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!slice.length && <p className="p-6 text-center text-sm text-muted">لا توجد صفوف مطابقة</p>}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span><span className="num">{out.length.toLocaleString("en-US")}</span> صف{out.length !== rows.length && <> من <span className="num">{rows.length.toLocaleString("en-US")}</span></>}</span>
        <div className="flex items-center gap-2">
          <select className="h-9 rounded-full bg-surface-2 px-3 text-xs" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }} aria-label="عدد الصفوف">
            {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{n} / صفحة</option>)}
          </select>
          <button className="btn btn-outline min-h-9" disabled={cur === 0} onClick={() => setPage(cur - 1)}>السابق</button>
          <span className="num">{cur + 1}/{pages}</span>
          <button className="btn btn-outline min-h-9" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>التالي</button>
        </div>
      </div>
    </div>
  );
}
