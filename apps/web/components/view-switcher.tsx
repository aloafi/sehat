"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChartArea, ChartBar, ChartCandlestick, ChartColumnBig, ChartColumnStacked, ChartLine, ChartPie, ChartScatter,
  Copy, Gauge, Grid3x3, Hash, LayoutGrid, Lollipop, RotateCcw, Shapes, SlidersHorizontal, Table2, Target, type LucideIcon,
} from "lucide-react";
import type { DatasetFull, GaugeStyle, Visual, VisualType } from "@/lib/types";
import { CHARTS, compatible, switchType } from "@/lib/cortex/charts";
import { profileDataset } from "@/lib/cortex/profile";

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
