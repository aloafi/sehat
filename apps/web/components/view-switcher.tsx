"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChartArea, ChartBar, ChartCandlestick, ChartColumnBig, ChartColumnStacked, ChartLine, ChartPie, ChartScatter,
  Copy, Gauge, Grid3x3, Hash, LayoutGrid, Lollipop, RotateCcw, Shapes, SlidersHorizontal, Table2, Target, type LucideIcon,
} from "lucide-react";
import type { DatasetFull, GaugeStyle, Visual, VisualType } from "@/lib/types";
import { CHARTS, compatible, switchType } from "@/lib/cortex/charts";
import { profileDataset } from "@/lib/cortex/profile";
import { keyOf } from "@/lib/viz";
import { markDefaults } from "./vizview";
import { EyeOff } from "lucide-react";

export const TYPE_ICON: Record<VisualType, LucideIcon> = {
  kpi: Hash, gauge: Gauge, bullet: Target, progress: SlidersHorizontal, line: ChartLine, area: ChartArea, bar: ChartBar,
  lollipop: Lollipop, stacked_bar: ChartColumnStacked, donut: ChartPie, treemap: LayoutGrid, scatter: ChartScatter,
  heatmap: Grid3x3, histogram: ChartColumnBig, box: ChartCandlestick, table: Table2,
};
const GAUGE: [GaugeStyle, string][] = [["pointer", "قوس بمؤشر"], ["ring", "حلقة"], ["linear", "مسطرة"], ["dial", "عدّاد"]];

/**
 * One-tap view switcher: shows every display type that fits this data (others are disabled with the reason).
 * The same numbers, a different picture. Optionally adds the view as a second chart.
 */
export function ViewSwitcher({ v, ds, onChange, onDuplicate, onReset, changed }: {
  v: Visual; ds: DatasetFull; onChange: (v: Visual) => void; onDuplicate?: (v: Visual) => void; onReset?: () => void; changed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const profile = useMemo(() => (open ? profileDataset(ds.rows, ds.columns) : null), [open, ds]);
  const options = useMemo(() => profile ? CHARTS.map((c) => {
    const cand = switchType(v, c.type, profile);
    const ok = compatible(cand, profile);
    return { c, cand, ok };
  }) : [], [profile, v]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  // values that can be hidden: the categories on the axis and the series names
  const values = useMemo(() => {
    if (!open) return [] as { col: string; vals: string[] }[];
    return [v.x, v.group].filter(Boolean).map((c) => {
      const isDate = ds.columns.find((x) => x.name === c)?.type === "date";
      const counts = new Map<string, number>();
      for (const r of ds.rows) { const k = keyOf(r[c!], isDate); counts.set(k, (counts.get(k) ?? 0) + 1); }
      return { col: c!, vals: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k]) => k) };
    }).filter((g) => g.vals.length > 1);
  }, [open, v.x, v.group, ds]);
  const hidden = new Set(v.hide ?? []);
  const toggle = (val: string) => {
    const n = new Set(hidden);
    if (n.has(val)) n.delete(val); else n.add(val);
    onChange({ ...v, hide: n.size ? [...n] : undefined });
  };

  const Icon = TYPE_ICON[v.type] ?? Shapes;
  return (
    <div ref={box} className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        className={`flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs transition ${changed ? "border-primary bg-primary-container text-on-primary-container" : "border-outline text-muted hover:border-primary hover:text-ink"}`}
        title="غيّري شكل العرض">
        <Icon className="size-4" aria-hidden /> <span className="hidden sm:inline">شكل العرض</span>
      </button>
      {open && (
        <div role="dialog" aria-label="اختيار شكل العرض"
          className="fixed inset-x-3 bottom-20 z-50 max-h-[70dvh] overflow-y-auto rounded-2xl border border-outline bg-surface-1 p-3 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-10 sm:bottom-auto sm:w-80">
          <p className="mb-2 text-xs text-muted">نفس الأرقام بشكل آخر. الأشكال الباهتة لا تناسب هذه البيانات.</p>
          <div className="grid grid-cols-4 gap-1.5">
            {options.map(({ c, cand, ok }) => {
              const I = TYPE_ICON[c.type] ?? Shapes;
              const active = v.type === c.type;
              return (
                <button key={c.type} disabled={!ok.ok} title={ok.ok ? c.label : `${c.label}: ${ok.reason}`}
                  onClick={() => { onChange({ ...cand, rec: { ...(cand.rec ?? { source: "user" }), source: "user" } }); if (c.type !== "gauge") setOpen(false); }}
                  className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[0.68rem] leading-tight ${active ? "border-primary bg-primary-container text-on-primary-container" : ok.ok ? "border-outline hover:border-primary" : "border-dashed border-outline opacity-35"}`}>
                  <I className="size-5" aria-hidden />{c.label}
                </button>
              );
            })}
          </div>
          {v.type === "gauge" && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs font-medium">شكل العدّاد</p>
              <div className="grid grid-cols-4 gap-1.5">
                {GAUGE.map(([k, l]) => (
                  <button key={k} onClick={() => onChange({ ...v, gaugeStyle: k })} aria-pressed={(v.gaugeStyle ?? "dial") === k}
                    className={`rounded-xl border px-1 py-1.5 text-[0.68rem] ${(v.gaugeStyle ?? "dial") === k ? "border-primary bg-primary-container text-on-primary-container" : "border-outline"}`}>{l}</button>
                ))}
              </div>
            </div>
          )}
          {(v.type === "line" || v.type === "area" || v.type === "bar" || v.type === "lollipop") && !v.group && (
            <div className="mt-3 border-t border-outline pt-3">
              <p className="mb-1.5 text-xs font-medium">تعليقات توضيحية على الرسم</p>
              <div className="flex flex-wrap gap-1.5">
                {([["avg", "خط المتوسط"], ...(v.type === "line" || v.type === "area" ? [["extremes", "الذروة والأدنى"]] : []), ...(v.target !== undefined ? [["target", "خط المستهدف"]] : [])] as [keyof NonNullable<Visual["marks"]>, string][]).map(([k, l]) => {
                  const on = markDefaults(v)[k];
                  return (
                    <button key={k} onClick={() => onChange({ ...v, marks: { ...(v.marks ?? {}), [k]: !on } })} aria-pressed={on}
                      className={`rounded-full border px-2.5 py-1 text-[0.7rem] ${on ? "border-primary bg-primary-container text-on-primary-container" : "border-outline"}`}>{on ? "✓ " : ""}{l}</button>
                  );
                })}
              </div>
            </div>
          )}
          {values.length > 0 && (
            <div className="mt-3 border-t border-outline pt-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"><EyeOff className="size-3.5" aria-hidden /> إخفاء قيم من هذا الرسم <span className="font-normal text-muted">(البيانات نفسها لا تتغير)</span></p>
              {values.map((g) => (
                <div key={g.col} className="mb-2">
                  {values.length > 1 && <p className="mb-1 text-[0.68rem] text-muted">{g.col}</p>}
                  <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                    {g.vals.map((val) => (
                      <button key={val} onClick={() => toggle(val)} aria-pressed={hidden.has(val)}
                        className={`rounded-full border px-2 py-0.5 text-[0.7rem] ${hidden.has(val) ? "border-bad/40 bg-bad-bg text-bad line-through" : "border-outline hover:border-primary"}`}>
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {hidden.size > 0 && <button className="text-xs text-primary underline" onClick={() => onChange({ ...v, hide: undefined })}>إظهار الكل</button>}
            </div>
          )}
          {(onDuplicate || (changed && onReset)) && (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-outline pt-3">
              {onDuplicate && <button className="btn btn-tonal min-h-8 flex-1 px-2 text-xs" onClick={() => { onDuplicate(v); setOpen(false); }}><Copy className="size-3.5" aria-hidden /> أضيفيه كعرض ثانٍ</button>}
              {changed && onReset && <button className="btn btn-outline min-h-8 flex-1 px-2 text-xs" onClick={() => { onReset(); setOpen(false); }}><RotateCcw className="size-3.5" aria-hidden /> الشكل الأصلي</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
