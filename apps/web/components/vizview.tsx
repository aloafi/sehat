"use client";

import { useMemo, useState } from "react";
import type { DsColumn, Visual, VizSpec } from "@/lib/types";
import { aggregateBy, aggregateOne, defaultAgg, scatterPoints, shareOf, keyOf } from "@/lib/viz";
import { zoneOf } from "@/lib/cortex/color";
import { fmtCompact, fmtNumber } from "@/lib/format";
import { EChart, PALETTE, alpha, type ChartClick, areaGrad, baseTextStyle, colorFor, grad, look, tipRows } from "./chart";
import { monthShort } from "@/lib/format";
import { ExtraChart, LinearGauge, ProgressView, zoneColor } from "./charts-extra";

type Row = Record<string, string | number | null>;

const aggLabel: Record<string, string> = { sum: "مجموع", avg: "متوسط", count: "عدد", min: "أدنى", max: "أعلى" };
const typeLabel: Record<string, string> = {
  kpi: "مؤشر", line: "اتجاه زمني", bar: "مقارنة", stacked_bar: "تركيب", donut: "حصص", scatter: "علاقة", heatmap: "خريطة حرارية", table: "جدول",
};

export const aggName = (a?: string) => ({ sum: "مجموع", avg: "متوسط", count: "عدد", min: "أدنى", max: "أعلى" } as Record<string, string>)[a ?? "sum"] ?? "";

/** "2026-03" → "مارس 2026" style label; leaves other values untouched. */
export function catLabel(c: string, isDate: boolean) {
  if (!isDate || !/^\d{4}-\d{2}/.test(c)) return c;
  return `${monthShort(c.slice(0, 7))} ${c.slice(2, 4)}`;
}

export function fmt(v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  if (Math.abs(v) >= 100000) return fmtCompact(v);
  return fmtNumber(v, Math.abs(v) < 100 && !Number.isInteger(v) ? 1 : 0);
}

export function KpiValue({ v, rows }: { v: Visual; rows: Row[] }) {
  const sh = v.share ? shareOf(rows, v.share.column, v.share.value) : null;
  const val = sh ? sh.pct : aggregateOne(rows, v.y, v.agg ?? defaultAgg(v.y));
  const z = val !== null && v.colors?.mode === "zones" ? zoneOf(val, v.colors.zones ?? []) : undefined;
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <p className="num text-[2.1rem] leading-none font-medium tracking-tight" style={z ? { color: z.color } : undefined}>{fmt(val)}{sh && "٪"}</p>
      {sh && <span className="text-xs text-muted"><span className="num">{sh.hit.toLocaleString("en-US")}</span> من <span className="num">{sh.total.toLocaleString("en-US")}</span></span>}
      {z?.label && <span className="chip" style={{ background: z.color + "22", color: z.color }}>● {z.label}</span>}
      {v.target !== undefined && <span className="text-xs text-muted">المستهدف <span className="num">{fmt(v.target)}</span></span>}
    </div>
  );
}

/** Small trend line under a KPI, plus change vs the previous period (coloured only when direction is known). */
export function KpiTrend({ v, rows, columns }: { v: Visual; rows: Row[]; columns: DsColumn[] }) {
  const t = columns.find((c) => c.type === "date");
  const data = useMemo(() => {
    if (!t || v.share) return null;
    const g = aggregateBy(rows, { ...v, type: "line", x: t.name, group: undefined }, columns);
    const pts = g.categories.map((c, i) => [c, g.series[0]?.data[i] ?? null] as const).sort((a, b) => a[0].localeCompare(b[0])).slice(-12);
    return pts.length >= 3 ? pts : null;
  }, [t, v, rows, columns]);
  if (!data) return null;
  const vals = data.map((d) => d[1]);
  const last = vals[vals.length - 1], prev = vals[vals.length - 2];
  const delta = last !== null && prev !== null && prev !== 0 ? ((last - prev) / Math.abs(prev)) * 100 : null;
  const good = delta === null || v.direction === undefined || v.direction === "undefined" || v.direction === "neutral" || v.direction === "target" ? null : (delta >= 0) === (v.direction === "higher");
  const c = PALETTE[0];
  const option = {
    animationDuration: 600, grid: { top: 4, bottom: 2, left: 2, right: 2 },
    xAxis: { type: "category", show: false, data: data.map((d) => d[0]), inverse: true }, yAxis: { type: "value", show: false, scale: true },
    tooltip: { ...look().tooltip, trigger: "axis" as const, formatter: (ps: { axisValueLabel: string; value: number }[]) => tipRows(catLabel(ps[0].axisValueLabel, true), [{ color: c, name: "", value: fmt(ps[0].value) }]) },
    series: [{ type: "line", data: vals, smooth: 0.4, showSymbol: false, lineStyle: { width: 2, color: c }, areaStyle: { color: areaGrad(c, 0.25) }, connectNulls: true }],
  };
  return (
    <div className="mt-3 flex items-end gap-3">
      <div className="min-w-0 flex-1"><EChart option={option} height={44} ariaLabel={`اتجاه ${v.title}`} /></div>
      {delta !== null && (
        <span className={`chip shrink-0 ${good === null ? "bg-surface-2 text-muted" : good ? "bg-good-bg text-good" : "bg-bad-bg text-bad"}`} title="مقارنة بالفترة السابقة">
          {delta >= 0 ? "▲" : "▼"} <span className="num">{fmtNumber(Math.abs(delta), 1)}٪</span>
        </span>
      )}
    </div>
  );
}

export function VizView({ spec, rows, columns }: { spec: VizSpec; rows: Row[]; columns: DsColumn[] }) {
  const kpis = spec.visuals.filter((v) => v.type === "kpi");
  const charts = spec.visuals.filter((v) => v.type !== "kpi");
  return (
    <div className="flex flex-col gap-4">
      {kpis.length > 0 && (
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-3">
          {kpis.map((v, i) => (
            <div key={i} className="card p-4 sm:p-5">
              <p className="text-xs text-muted">{aggLabel[v.agg ?? defaultAgg(v.y)]} · {v.title}</p>
              <p className="num mt-2 text-[1.9rem] leading-none font-bold">{fmt(aggregateOne(rows, v.y, v.agg ?? defaultAgg(v.y)))}</p>
              <p className="mt-2 text-xs text-muted">{v.why}</p>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {charts.map((v, i) => (
          <div key={i} className={`card min-w-0 p-4 sm:p-5 ${v.type === "table" || v.type === "heatmap" ? "lg:col-span-2" : ""}`}>
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-semibold">{v.title}</h3>
                <p className="mt-0.5 text-xs text-muted">{v.why}</p>
              </div>
              <span className="chip shrink-0 bg-surface-2 text-muted">{typeLabel[v.type]}</span>
            </div>
            {v.type === "table" ? <DataTable rows={rows} columns={columns} /> : <VisualChart v={v} rows={rows} columns={columns} />}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Rows without the values someone chose to hide from this chart (x categories or group names). */
export function visibleRows(v: Visual, rows: Row[], columns: DsColumn[]): Row[] {
  if (!v.hide?.length) return rows;
  const hide = new Set(v.hide);
  const isDate = (c?: string) => columns.find((x) => x.name === c)?.type === "date";
  const cols = [v.x, v.group].filter(Boolean) as string[];
  return rows.filter((r) => !cols.some((c) => hide.has(keyOf(r[c], isDate(c)))));
}

/** Default annotations: line charts show average and peak/low; any chart with a target shows it. */
export function markDefaults(v: Visual, isLine = v.type === "line" || v.type === "area", n = 1) {
  return {
    avg: v.marks?.avg ?? (isLine && n === 1),
    extremes: v.marks?.extremes ?? (isLine && n === 1),
    target: v.marks?.target ?? true,
  };
}

export function VisualChart({ v, rows: all, columns, onPick }: { v: Visual; rows: Row[]; columns: DsColumn[]; onPick?: (value: string) => void }) {
  const rows = useMemo(() => visibleRows(v, all, columns), [v, all, columns]);
  if (v.type === "progress") return <ProgressView v={v} rows={rows} />;
  if (v.type === "gauge" && v.gaugeStyle === "linear") return <LinearGauge v={v} rows={rows} />;
  if (["gauge", "bullet", "histogram", "box", "treemap"].includes(v.type)) return <ExtraChart v={v} rows={rows} columns={columns} />;
  return <BaseChart v={v} rows={rows} columns={columns} onPick={onPick} />;
}

function BaseChart({ v, rows, columns, onPick }: { v: Visual; rows: Row[]; columns: DsColumn[]; onPick?: (value: string) => void }) {
  const { option, height } = useMemo(() => {
    const L = look();
    const { muted, ink } = L;
    const base = { textStyle: baseTextStyle(), color: PALETTE, ...L.anim };
    type P = { color: string; seriesName: string; value: number | null; axisValueLabel?: string; name: string };
    const axisTip = (shadow: boolean) => ({
      ...L.tooltip, trigger: "axis" as const,
      axisPointer: shadow ? { type: "shadow" as const, shadowStyle: { color: alpha("#94a3b8", 0.12) } } : { type: "line" as const, lineStyle: { color: L.outline, type: "dashed" as const } },
      formatter: (ps: P[]) => tipRows(ps[0]?.axisValueLabel ?? ps[0]?.name ?? "", ps.filter((p) => p.seriesName && p.value !== undefined).map((p) => ({ color: typeof p.color === "string" ? p.color : PALETTE[0], name: p.seriesName, value: fmt(p.value) }))),
    });
    const legend = (n: number) => (n > 1 ? { legend: { ...L.legend, type: "scroll" as const, top: 0, right: 0 } } : {});

    if (v.type === "scatter") {
      const pts = scatterPoints(rows, v.x!, v.y!);
      return {
        height: 300,
        option: {
          ...base,
          tooltip: { ...L.tooltip, trigger: "item" as const, formatter: (p: { value: number[] }) => tipRows("", [{ color: PALETTE[0], name: v.x!, value: fmt(p.value[0]) }, { color: PALETTE[0], name: v.y!, value: fmt(p.value[1]) }]) },
          grid: { top: 20, bottom: 40, left: 8, right: 16, containLabel: true },
          xAxis: { type: "value", name: v.x, nameLocation: "middle", nameGap: 28, nameTextStyle: { color: muted, fontSize: 11 }, scale: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...L.axisLabel, formatter: (x: number) => fmt(x) }, splitLine: L.split },
          yAxis: { type: "value", name: v.y, nameTextStyle: { color: muted, fontSize: 11 }, scale: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...L.axisLabel, formatter: (x: number) => fmt(x) }, splitLine: L.split },
          series: [{ type: "scatter", data: pts, symbolSize: 10, itemStyle: { color: alpha(PALETTE[0], 0.55), borderColor: PALETTE[0], borderWidth: 1 }, emphasis: { scale: 1.6, itemStyle: { color: PALETTE[0] } } }],
        },
      };
    }

    const g = aggregateBy(rows, v, columns);
    const xIsDate = columns.find((c) => c.name === v.x)?.type === "date";
    const labels = g.categories.map((c) => catLabel(c, xIsDate));
    const multi = g.series.length > 1;
    const yName = v.y ? `${v.y}${v.agg ? ` (${aggName(v.agg ?? defaultAgg(v.y))})` : ""}` : "عدد السجلات";

    if (v.type === "donut") {
      const data: { name: string; value: number; itemStyle: { color: string }; label?: unknown }[] = g.categories.map((c, i) => ({ name: c, value: g.series[0]?.data[i] ?? 0, itemStyle: { color: colorFor(c) } }));
      const total = data.reduce((a, d) => a + (d.value ?? 0), 0);
      // total in the hole: one centred label on the first slice
      if (data[0]) data[0].label = { show: true, position: "center", formatter: () => `{v|${fmt(total)}}\n{l|الإجمالي}`, rich: { v: { fontSize: 22, fontWeight: 600, color: ink, lineHeight: 30 }, l: { fontSize: 11, color: muted } } };
      const pct = new Map(data.map((d) => [d.name, total ? ((d.value ?? 0) / total) * 100 : 0]));
      return {
        height: 300,
        option: {
          ...base,
          tooltip: { ...L.tooltip, trigger: "item" as const, formatter: (p: { name: string; value: number; percent: number; color: string }) => tipRows(p.name, [{ color: p.color, name: `${fmtNumber(p.percent, 1)}٪`, value: fmt(p.value) }]) },
          legend: { ...L.legend, type: "scroll" as const, bottom: 0, formatter: (n: string) => `${n} (${fmtNumber(pct.get(n) ?? 0, 0)}٪)` },
          series: [{
            type: "pie", radius: ["54%", "76%"], center: ["50%", "45%"], padAngle: 2, data,
            itemStyle: { borderRadius: 6, borderColor: L.surface, borderWidth: 2 },
            label: { show: false }, labelLine: { show: false },
            emphasis: { scale: true, scaleSize: 5 },
          }],
        },
      };
    }

    if (v.type === "heatmap") {
      // the dimension with more values goes down the side so labels stay readable on narrow screens
      const swap = g.categories.length > g.series.length;
      const xs = swap ? g.series.map((s) => s.name) : labels;
      const ys = swap ? labels : g.series.map((s) => s.name);
      const data: [number, number, number | null][] = [];
      g.series.forEach((s, si) => s.data.forEach((val, ci) => data.push(swap ? [si, ci, val] : [ci, si, val])));
      const vals = data.map((d) => d[2]).filter((x): x is number => x !== null);
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const items = data.map((d) => ({ value: d, label: { color: d[2] !== null && (d[2] - lo) / (hi - lo || 1) > 0.5 ? "#ffffff" : "#1e293b" } }));
      return {
        height: Math.max(240, ys.length * 36 + 110),
        option: {
          ...base,
          tooltip: { ...L.tooltip, trigger: "item" as const, formatter: (p: { value: [number, number, number]; color: string }) => tipRows(`${ys[p.value[1]]} · ${xs[p.value[0]]}`, [{ color: p.color, name: yName, value: fmt(p.value[2]) }]) },
          grid: { top: 28, bottom: 52, left: 8, right: 8, containLabel: true },
          xAxis: { type: "category", data: xs, inverse: true, position: "top", axisTick: { show: false }, axisLine: { show: false }, axisLabel: { ...L.axisLabel, interval: 0, hideOverlap: true } },
          yAxis: { type: "category", data: ys, position: "right", inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { ...L.axisLabel, color: ink } },
          visualMap: { min: lo, max: hi, calculable: false, orient: "horizontal", left: "center", bottom: 0, itemHeight: 160, itemWidth: 8, textStyle: { color: muted, fontSize: 10 }, formatter: (x: number) => fmt(x), inRange: { color: ["#eef2ff", "#c7d2fe", "#818cf8", "#4f46e5", "#312e81"] } },
          series: [{ type: "heatmap", data: items, itemStyle: { borderColor: L.surface, borderWidth: 3, borderRadius: 8 }, emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(15,23,42,.25)" } }, label: { show: xs.length <= 6, fontSize: 11, fontWeight: 500, formatter: (p: { value: number[] }) => fmt(p.value[2]) } }],
        },
      };
    }

    const horizontal = (v.type === "bar" || v.type === "lollipop") && !columns.find((c) => c.name === v.x && c.type === "date") && g.categories.length > 6;
    const isLine = v.type === "line" || v.type === "area";
    const lolli = v.type === "lollipop";
    const single = v.colors?.mode === "single" && v.colors.color ? v.colors.color : undefined;
    const stacked = v.type === "stacked_bar";
    const zones = v.colors?.mode === "zones" && !multi;
    const n = g.series.length;
    const series = g.series.map((s, si) => {
      const c = multi ? colorFor(s.name) : single ?? PALETTE[si];
      const top = stacked && si === n - 1;
      return {
        name: s.name,
        color: c,
        type: isLine ? "line" : "bar",
        data: s.data,
        smooth: isLine ? 0.35 : undefined,
        symbol: isLine ? "circle" : undefined,
        symbolSize: isLine ? 8 : undefined,
        showSymbol: isLine ? s.data.length <= 12 : undefined,
        lineStyle: isLine ? { width: 3, cap: "round" } : undefined,
        itemStyle: isLine
          ? { color: c, borderColor: L.surface, borderWidth: 2 }
          : {
            borderRadius: lolli ? 0 : stacked ? (top ? (horizontal ? [8, 0, 0, 8] : [8, 8, 0, 0]) : 0) : horizontal ? [8, 0, 0, 8] : [8, 8, 0, 0],
            color: zones ? (p: { value: number }) => zoneColor(v, p.value) ?? c : lolli ? c : grad(c, horizontal ? "h" : "v", 1, 0.78),
          },
        stack: stacked ? "t" : undefined,
        barMaxWidth: horizontal ? 20 : 34,
        barCategoryGap: "38%",
        barWidth: lolli ? 3 : undefined,
        showBackground: !isLine && !stacked && !multi && !lolli && horizontal,
        backgroundStyle: { color: alpha("#94a3b8", 0.1), borderRadius: 8 },
        connectNulls: isLine,
        emphasis: { focus: multi ? "series" : "none" },
        areaStyle: isLine && (v.type === "area" || n === 1) ? { color: areaGrad(c, v.type === "area" ? 0.35 : 0.22) } : isLine && n <= 3 ? { color: areaGrad(c, 0.08) } : undefined,
        endLabel: isLine && multi && n <= 5 ? { show: true, color: c, fontSize: 11, fontWeight: 600, formatter: (p: { value: number }) => fmt(p.value) } : undefined,
        label: !isLine && !stacked && n === 1 && g.categories.length <= 15 && !lolli
          ? { show: true, position: horizontal ? "left" : "top", distance: 6, color: ink, fontSize: 11, fontWeight: 500, formatter: (p: { value: number }) => fmt(p.value) }
          : undefined,
      };
    });
    // ---- annotations (single series only, so they never mislead across groups) ----
    const marks = markDefaults(v, isLine, n);
    if (n === 1 && series[0] && (v.type === "line" || v.type === "area" || v.type === "bar" || v.type === "lollipop")) {
      const vals = g.series[0].data.filter((x): x is number => x !== null);
      const lines: object[] = [];
      if (marks.avg && vals.length >= 3) {
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        lines.push({ yAxis: horizontal ? undefined : avg, xAxis: horizontal ? avg : undefined, lineStyle: { color: muted, type: "dotted", width: 1.2 }, label: { formatter: `المتوسط ${fmt(avg)}`, color: muted, fontSize: 10, position: horizontal ? "insideEndTop" : "insideStartTop" } });
      }
      if (marks.target && v.target !== undefined) {
        lines.push({ yAxis: horizontal ? undefined : v.target, xAxis: horizontal ? v.target : undefined, lineStyle: { color: "#f59e0b", type: "dashed", width: 2 }, label: { formatter: `المستهدف ${fmt(v.target)}`, color: "#b45309", fontSize: 10, position: horizontal ? "insideEndBottom" : "insideEndTop" } });
      }
      const s0 = series[0] as Record<string, unknown>;
      if (lines.length) s0.markLine = { silent: true, symbol: "none", data: lines };
      if (marks.extremes && isLine && vals.length >= 4) {
        const c = (s0.color as string) ?? PALETTE[0];
        s0.markPoint = {
          symbol: "pin", symbolSize: 40, label: { color: "#fff", fontSize: 9, formatter: (p: { value: number }) => fmt(p.value) },
          data: [{ type: "max", name: "الذروة", itemStyle: { color: c } }, { type: "min", name: "الأدنى", itemStyle: { color: "#94a3b8" }, symbolRotate: 180, label: { offset: [0, 7], color: "#fff", fontSize: 9, formatter: (p: { value: number }) => fmt(p.value) } }],
        };
      }
    }
    if (lolli) {
      (series as unknown[]).push({
        type: "scatter", data: g.series[0].data, symbolSize: 14, z: 3,
        itemStyle: { color: zones ? (p: { value: number }) => zoneColor(v, p.value) ?? (single ?? PALETTE[0]) : single ?? PALETTE[0], borderColor: L.surface, borderWidth: 3, shadowBlur: 6, shadowColor: "rgba(15,23,42,.18)" },
        label: { show: g.categories.length <= 15, position: horizontal ? "left" : "top", distance: 8, color: ink, fontSize: 11, fontWeight: 500, formatter: (p: { value: number }) => fmt(p.value) },
      });
    }
    const catAxis = { type: "category", data: labels, inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { ...L.axisLabel, color: horizontal ? ink : muted, hideOverlap: true } };
    const valAxis = {
      type: "value", min: (e: { min: number }) => Math.min(0, e.min), name: yName, nameTextStyle: { color: muted, fontSize: 11, align: "right" as const, padding: [0, 0, 4, 0] },
      axisLine: { show: false }, axisTick: { show: false }, splitNumber: 4, splitLine: L.split, axisLabel: { ...L.axisLabel, formatter: (x: number) => fmt(x) },
    };
    return {
      height: horizontal ? Math.max(240, g.categories.length * 34 + 40) : 300,
      option: {
        ...base,
        tooltip: axisTip(!isLine),
        ...legend(n),
        grid: { top: n > 1 ? 36 : 16, bottom: 8, left: isLine && multi && n <= 5 ? 52 : 8, right: 8, containLabel: true },
        xAxis: horizontal ? { ...valAxis, name: "", inverse: true, splitLine: { show: false }, axisLabel: { show: false } } : { ...catAxis, boundaryGap: !isLine },
        yAxis: horizontal ? { ...catAxis, position: "right", inverse: true } : { ...valAxis, name: "", position: "right", ...(v.type === "line" && multi ? { min: undefined, scale: true } : {}) },
        series,
      },
    };
  }, [v, rows, columns]);
  // click on a bar / slice / cell → the underlying value (raw key, not the display label)
  const keys = useMemo(() => (v.type === "scatter" || !v.x ? null : aggregateBy(rows, v, columns)), [v, rows, columns]);
  const pick = onPick && keys ? (p: ChartClick) => {
    if (p.componentType !== "series") return;
    if (p.seriesType === "pie") return onPick(p.name);
    if (v.type === "heatmap") return;
    const k = keys.categories[p.dataIndex];
    if (k !== undefined) onPick(k);
  } : undefined;
  return <EChart option={option} height={height} ariaLabel={v.title} onPick={pick} />;
}

export function DataTable({ rows, columns }: { rows: Row[]; columns: DsColumn[] }) {
  const [page, setPage] = useState(0);
  const size = 25;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const slice = rows.slice(page * size, page * size + size);
  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-outline scroll-thin">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-surface-2 text-xs text-muted">
            <tr>{columns.map((c) => <th key={c.name} className="px-3 py-2 text-right font-semibold whitespace-nowrap">{c.name}</th>)}</tr>
          </thead>
          <tbody>
            {slice.map((r, i) => (
              <tr key={i} className="border-t border-outline">
                {columns.map((c) => (
                  <td key={c.name} className={`px-3 py-2 whitespace-nowrap ${c.type === "number" ? "num text-right" : ""}`}>
                    {c.type === "number" ? fmt(typeof r[c.name] === "number" ? (r[c.name] as number) : Number(r[c.name])) : String(r[c.name] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm text-muted">
          <span>صفحة <span className="num">{page + 1}</span> من <span className="num">{pages}</span></span>
          <div className="flex gap-2">
            <button className="btn btn-outline min-h-9" disabled={page === 0} onClick={() => setPage(page - 1)}>السابق</button>
            <button className="btn btn-outline min-h-9" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>التالي</button>
          </div>
        </div>
      )}
    </div>
  );
}
