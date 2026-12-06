"use client";

import { useMemo, useState } from "react";
import type { DsColumn, Visual, VizSpec } from "@/lib/types";
import { aggregateBy, aggregateOne, defaultAgg, scatterPoints, shareOf } from "@/lib/viz";
import { zoneOf } from "@/lib/cortex/color";
import { fmtCompact, fmtNumber } from "@/lib/format";
import { EChart, PALETTE, baseTextStyle, colorFor, cssVar } from "./chart";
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

export function VisualChart({ v, rows, columns }: { v: Visual; rows: Row[]; columns: DsColumn[] }) {
  if (v.type === "progress") return <ProgressView v={v} rows={rows} />;
  if (v.type === "gauge" && v.gaugeStyle === "linear") return <LinearGauge v={v} rows={rows} />;
  if (["gauge", "bullet", "histogram", "box", "treemap"].includes(v.type)) return <ExtraChart v={v} rows={rows} columns={columns} />;
  return <BaseChart v={v} rows={rows} columns={columns} />;
}

function BaseChart({ v, rows, columns }: { v: Visual; rows: Row[]; columns: DsColumn[] }) {
  const { option, height } = useMemo(() => {
    const muted = cssVar("--muted");
    const outline = cssVar("--outline");
    const ink = cssVar("--ink");
    const base = { textStyle: baseTextStyle(), color: PALETTE, tooltip: { trigger: "axis" as const, valueFormatter: (x: number) => fmt(x) } };
    const legend = (n: number) => (n > 1 ? { legend: { type: "scroll" as const, bottom: 0, textStyle: { color: muted }, icon: "circle" } } : {});

    if (v.type === "scatter") {
      const pts = scatterPoints(rows, v.x!, v.y!);
      return {
        height: 300,
        option: {
          ...base,
          tooltip: { trigger: "item" as const, formatter: (p: { value: number[] }) => `${v.x}: ${fmt(p.value[0])}<br/>${v.y}: ${fmt(p.value[1])}` },
          grid: { top: 16, bottom: 36, left: 8, right: 16, containLabel: true },
          xAxis: { type: "value", name: v.x, nameLocation: "middle", nameGap: 26, scale: true, axisLabel: { color: muted }, splitLine: { lineStyle: { color: outline, type: "dashed" } } },
          yAxis: { type: "value", name: v.y, scale: true, axisLabel: { color: muted }, splitLine: { lineStyle: { color: outline, type: "dashed" } } },
          series: [{ type: "scatter", data: pts, symbolSize: 8, itemStyle: { opacity: 0.75 } }],
        },
      };
    }

    const g = aggregateBy(rows, v, columns);
    const xIsDate = columns.find((c) => c.name === v.x)?.type === "date";
    const labels = g.categories.map((c) => catLabel(c, xIsDate));
    const multi = g.series.length > 1;
    const yName = v.y ? `${v.y}${v.agg ? ` (${aggName(v.agg ?? defaultAgg(v.y))})` : ""}` : "العدد";

    if (v.type === "donut") {
      const data = g.categories.map((c, i) => ({ name: c, value: g.series[0]?.data[i] ?? 0, itemStyle: { color: colorFor(c) } }));
      return {
        height: 300,
        option: {
          ...base,
          tooltip: { trigger: "item" as const, formatter: (p: { name: string; value: number; percent: number }) => `${p.name}<br/><b>${fmt(p.value)}</b> (${fmtNumber(p.percent, 1)}٪)` },
          legend: { bottom: 0, type: "scroll" as const, textStyle: { color: muted }, icon: "circle" },
          series: [{ type: "pie", radius: ["48%", "72%"], center: ["50%", "45%"], data, label: { color: ink, formatter: "{d}%" }, itemStyle: { borderColor: cssVar("--surface-1"), borderWidth: 2 } }],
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
      const items = data.map((d) => ({ value: d, label: { color: d[2] !== null && (d[2] - lo) / (hi - lo || 1) > 0.45 ? "#ffffff" : "#1f1f1f" } }));
      return {
        height: Math.max(240, ys.length * 34 + 110),
        option: {
          ...base,
          tooltip: { trigger: "item" as const, formatter: (p: { value: [number, number, number] }) => `${ys[p.value[1]]} · ${xs[p.value[0]]}<br/><b>${fmt(p.value[2])}</b>` },
          grid: { top: 28, bottom: 56, left: 8, right: 8, containLabel: true },
          xAxis: { type: "category", data: xs, inverse: true, position: "top", axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: muted, interval: 0, hideOverlap: true } },
          yAxis: { type: "category", data: ys, position: "right", inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: ink } },
          visualMap: { min: Math.min(...vals), max: Math.max(...vals), calculable: false, orient: "horizontal", left: "center", bottom: 0, itemHeight: 140, itemWidth: 10, textStyle: { color: muted }, formatter: (x: number) => fmt(x), inRange: { color: ["#e8f0fe", "#8ab4f8", "#1a73e8", "#0b3d91"] } },
          series: [{ type: "heatmap", data: items, itemStyle: { borderColor: cssVar("--surface-1"), borderWidth: 2, borderRadius: 4 }, label: { show: xs.length <= 6, fontSize: 11, formatter: (p: { value: number[] }) => fmt(p.value[2]) } }],
        },
      };
    }

    const horizontal = (v.type === "bar" || v.type === "lollipop") && !columns.find((c) => c.name === v.x && c.type === "date") && g.categories.length > 6;
    const isLine = v.type === "line" || v.type === "area";
    const lolli = v.type === "lollipop";
    const single = v.colors?.mode === "single" && v.colors.color ? v.colors.color : undefined;
    const stacked = v.type === "stacked_bar";
    const series = g.series.map((s, si) => ({
      name: s.name,
      color: multi ? colorFor(s.name) : single ?? PALETTE[si],
      type: isLine ? "line" : "bar",
      data: s.data,
      smooth: isLine ? 0.25 : undefined,
      symbol: isLine ? "circle" : undefined,
      symbolSize: isLine ? 5 : undefined,
      stack: stacked ? "t" : undefined,
      barMaxWidth: 26,
      connectNulls: isLine,
      barWidth: lolli ? 3 : undefined,
      itemStyle: !isLine
        ? { borderRadius: stacked || lolli ? 0 : horizontal ? [6, 0, 0, 6] : [6, 6, 0, 0], ...(v.colors?.mode === "zones" && !multi ? { color: (p: { value: number }) => zoneColor(v, p.value) ?? single ?? PALETTE[0] } : {}) }
        : undefined,
      areaStyle: isLine && (v.type === "area" || g.series.length === 1) ? { opacity: v.type === "area" ? 0.35 : 0.12 } : undefined,
      label: !isLine && !stacked && g.series.length === 1 && g.categories.length <= 15 ? { show: true, position: horizontal ? "left" : "top", color: muted, fontSize: 11, formatter: (p: { value: number }) => fmt(p.value) } : undefined,
    }));
    if (lolli) {
      (series as unknown[]).push({ type: "scatter", data: g.series[0].data, symbolSize: 12, color: single ?? PALETTE[0], z: 3, label: { show: g.categories.length <= 15, position: horizontal ? "left" : "top", color: muted, fontSize: 11, formatter: (p: { value: number }) => fmt(p.value) } });
      (series[0] as { label?: unknown }).label = undefined;
    }
    const catAxis = { type: "category", data: labels, inverse: true, axisTick: { show: false }, axisLine: { lineStyle: { color: outline } }, axisLabel: { color: horizontal ? ink : muted, hideOverlap: true } };
    const valAxis = { type: "value", min: (e: { min: number }) => Math.min(0, e.min), name: yName, nameTextStyle: { color: muted, fontSize: 11, align: "right" as const }, splitLine: { lineStyle: { color: outline } }, axisLabel: { color: muted, formatter: (x: number) => fmt(x) } };
    return {
      height: horizontal ? Math.max(240, g.categories.length * 32 + 40) : 300,
      option: {
        ...base,
        ...legend(g.series.length),
        grid: { top: 24, bottom: g.series.length > 1 ? 40 : 12, left: 8, right: 8, containLabel: true },
        xAxis: horizontal ? { ...valAxis, name: "", inverse: true } : catAxis,
        yAxis: horizontal ? { ...catAxis, position: "right", inverse: true } : { ...valAxis, position: "right" },
        series,
      },
    };
  }, [v, rows, columns]);
  return <EChart option={option} height={height} ariaLabel={v.title} />;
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
