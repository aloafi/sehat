"use client";

import { useMemo } from "react";
import type { DsColumn, Visual } from "@/lib/types";
import { aggregateBy, aggregateOne, defaultAgg } from "@/lib/viz";
import { numStats, quantile, toNum } from "@/lib/cortex/profile";
import { SEMANTIC, textOn, zoneOf } from "@/lib/cortex/color";
import { fmtCompact, fmtNumber } from "@/lib/format";
import { EChart, PALETTE, alpha, baseTextStyle, colorFor, cssVar, grad, look, tipRows } from "./chart";

type Row = Record<string, string | number | null>;

const f = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : Math.abs(v) >= 100000 ? fmtCompact(v) : fmtNumber(v, Math.abs(v) < 100 && !Number.isInteger(v) ? 1 : 0);

export function zoneColor(v: Visual, value: number | null | undefined) {
  if (value === null || value === undefined || v.colors?.mode !== "zones") return undefined;
  return zoneOf(value, v.colors.zones ?? [])?.color;
}

function scale(v: Visual, value: number | null) {
  const min = v.min ?? 0;
  const max = v.max ?? Math.max(100, Math.ceil(((value ?? 0) * 1.2) / 10) * 10);
  return { min, max };
}

export function ProgressView({ v, rows }: { v: Visual; rows: Row[] }) {
  const value = aggregateOne(rows, v.y, v.agg ?? defaultAgg(v.y));
  const { min, max } = scale(v, value);
  const pct = (x: number) => `${Math.max(0, Math.min(100, ((x - min) / (max - min || 1)) * 100))}%`;
  const z = value !== null ? zoneOf(value, v.colors?.zones ?? []) : undefined;
  const fill = z?.color ?? v.colors?.color ?? PALETTE[0];
  const zones = v.colors?.mode === "zones" ? v.colors.zones ?? [] : [];
  return (
    <div className="pt-2" role="img" aria-label={`${v.title}: ${f(value)}${v.target !== undefined ? ` من مستهدف ${f(v.target)}` : ""}${z?.label ? `، ${z.label}` : ""}`}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="num text-3xl font-medium" style={{ color: fill }}>{f(value)}</span>
        <span className="text-xs text-muted">{z?.label && <b style={{ color: fill }}>● {z.label} · </b>}{v.target !== undefined && <>المستهدف <span className="num">{f(v.target)}</span> · </>}<span className="num">{f(min)}–{f(max)}</span></span>
      </div>
      <div className="relative h-4 overflow-hidden rounded-full bg-surface-2">
        {zones.map((zn, i) => {
          const from = i === 0 ? min : zones[i - 1].to;
          return <span key={i} className="absolute inset-y-0 opacity-25" style={{ insetInlineStart: pct(from), width: `calc(${pct(zn.to)} - ${pct(from)})`, background: zn.color }} />;
        })}
        <span className="absolute inset-y-0 rounded-full transition-all" style={{ insetInlineStart: 0, width: pct(value ?? min), background: fill }} />
        {v.target !== undefined && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ insetInlineStart: pct(v.target) }} title={`المستهدف ${f(v.target)}`} />}
      </div>
      {v.target !== undefined && value !== null && (
        <p className="mt-2 text-xs text-muted">الإنجاز <span className="num">{fmtNumber((value / (v.target || 1)) * 100, 0)}٪</span> من المستهدف</p>
      )}
    </div>
  );
}

/** Straight scale with colour zones and a pointer above the current value. */
export function LinearGauge({ v, rows }: { v: Visual; rows: Row[] }) {
  const value = aggregateOne(rows, v.y, v.agg ?? defaultAgg(v.y));
  const { min, max } = scale(v, value);
  const pct = (x: number) => `${Math.max(0, Math.min(100, ((x - min) / (max - min || 1)) * 100))}%`;
  const zones = v.colors?.mode === "zones" ? v.colors.zones ?? [] : [];
  const z = value !== null ? zoneOf(value, zones) : undefined;
  const fill = z?.color ?? v.colors?.color ?? PALETTE[0];
  return (
    <div className="px-1 pt-3 pb-1" role="img" aria-label={`${v.title}: ${f(value)}${z?.label ? `، ${z.label}` : ""}${v.target !== undefined ? `، المستهدف ${f(v.target)}` : ""}`}>
      <div className="mb-6 flex items-baseline justify-between gap-2">
        <span className="num text-4xl font-medium" style={{ color: fill }}>{f(value)}</span>
        {z?.label && <span className="chip font-semibold" style={{ background: `${fill}22`, color: fill }}>● {z.label}</span>}
      </div>
      <div className="relative">
        <span className="absolute -top-5 text-ink transition-all" style={{ insetInlineStart: pct(value ?? min), transform: "translateX(50%)" }} aria-hidden>
          <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 12 0 0h16z" fill="currentColor" /></svg>
        </span>
        <div className="flex h-3.5 overflow-hidden rounded-full bg-surface-2">
          {zones.length ? zones.map((zn, i) => {
            const from = i === 0 ? min : zones[i - 1].to;
            return <span key={i} style={{ width: `calc(${pct(zn.to)} - ${pct(from)})`, background: zn.color }} />;
          }) : <span style={{ width: pct(value ?? min), background: fill }} />}
        </div>
        {v.target !== undefined && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ insetInlineStart: pct(v.target) }} title={`المستهدف ${f(v.target)}`} />}
      </div>
      <div className="mt-1.5 flex justify-between text-[0.7rem] text-muted">
        <span className="num">{f(min)}</span>
        {v.target !== undefined && <span>المستهدف <span className="num">{f(v.target)}</span></span>}
        <span className="num">{f(max)}</span>
      </div>
    </div>
  );
}

export function ExtraChart({ v, rows, columns }: { v: Visual; rows: Row[]; columns: DsColumn[] }) {
  const { option, height } = useMemo(() => {
    const muted = cssVar("--muted");
    const outline = cssVar("--outline");
    const ink = cssVar("--ink");
    const L = look();
    const base = { textStyle: baseTextStyle(), color: PALETTE, ...L.anim };
    const agg = v.agg ?? defaultAgg(v.y);

    if (v.type === "gauge") {
      const value = aggregateOne(rows, v.y, agg);
      const { min, max } = scale(v, value);
      const zones = v.colors?.mode === "zones" ? v.colors.zones ?? [] : [];
      const stops: [number, string][] = zones.length
        ? zones.map((z) => [Math.max(0, Math.min(1, (z.to - min) / (max - min || 1))), z.color])
        : [[Math.max(0, Math.min(1, ((value ?? min) - min) / (max - min || 1))), v.colors?.color ?? PALETTE[0]], [1, cssVar("--surface-3")]];
      if (stops.length && stops[stops.length - 1][0] < 1) stops.push([1, stops[stops.length - 1][1]]);
      const z = value !== null ? zoneOf(value, zones) : undefined;
      const style = v.gaugeStyle ?? "dial";
      const fill = z?.color ?? v.colors?.color ?? PALETTE[0];
      const tip = { ...L.tooltip, formatter: () => `${v.title}<br/><b>${f(value)}</b>${v.target !== undefined ? `<br/>المستهدف ${f(v.target)}` : ""}${z?.label ? `<br/>${z.label}` : ""}` };
      const ends = (x: number) => (x === min || x === max ? f(x) : "");
      const status = { show: true, color: z?.color ?? muted, fontSize: 12, fontWeight: 600 };
      const targetMark = (start: number, end: number, center: string[], radius: string) => v.target === undefined ? [] : [{
        type: "gauge", min, max, startAngle: start, endAngle: end, radius, center,
        axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, detail: { show: false }, title: { show: false },
        pointer: { icon: "rect", length: "16%", width: 3, offsetCenter: [0, "-84%"], itemStyle: { color: ink } },
        data: [{ value: v.target }],
      }];

      if (style === "ring") {
        // Progress ring: the arc fills to the value in its zone colour.
        const series: unknown[] = [{
          type: "gauge", min, max, startAngle: 225, endAngle: -45, radius: "88%", center: ["50%", "54%"],
          progress: { show: true, width: 16, roundCap: true, itemStyle: { color: fill } },
          axisLine: { roundCap: true, lineStyle: { width: 16, color: [[1, cssVar("--surface-3")]] } },
          pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false },
          axisLabel: { distance: -38, color: muted, fontSize: 10, formatter: ends },
          title: { ...status, offsetCenter: [0, "30%"] },
          detail: { valueAnimation: true, offsetCenter: [0, "-2%"], fontSize: 28, fontWeight: 500, color: ink, formatter: (x: number) => f(x) },
          data: [{ value: value ?? 0, name: z?.label ? `● ${z.label}` : "" }],
        }, ...targetMark(225, -45, ["50%", "54%"], "88%")];
        return { height: 230, option: { ...base, tooltip: tip, series } };
      }

      if (style === "pointer") {
        // Half arc of colour zones with a pointer marker riding on the band (no needle).
        const series: unknown[] = [{
          type: "gauge", min, max, startAngle: 180, endAngle: 0, radius: "100%", center: ["50%", "78%"],
          axisLine: { lineStyle: { width: 14, color: stops } },
          pointer: { icon: "triangle", length: "14%", width: 16, offsetCenter: [0, "-66%"], itemStyle: { color: ink } },
          anchor: { show: false }, axisTick: { show: false },
          splitLine: { distance: -14, length: 14, lineStyle: { color: cssVar("--surface-1"), width: 3 } },
          axisLabel: { distance: 20, color: muted, fontSize: 10, formatter: ends },
          title: { ...status, offsetCenter: [0, "-8%"] },
          detail: { valueAnimation: true, offsetCenter: [0, "-30%"], fontSize: 28, fontWeight: 500, color: z?.color ?? ink, formatter: (x: number) => f(x) },
          data: [{ value: value ?? 0, name: z?.label ? `● ${z.label}` : "" }],
        }, ...targetMark(180, 0, ["50%", "78%"], "100%")];
        return { height: 200, option: { ...base, tooltip: tip, series } };
      }

      const series: unknown[] = [{
        type: "gauge", min, max, startAngle: 200, endAngle: -20, radius: "92%", center: ["50%", "62%"],
        axisLine: { lineStyle: { width: 16, color: stops } },
        pointer: { length: "58%", width: 5, itemStyle: { color: ink } },
        anchor: { show: true, size: 10, itemStyle: { color: ink } },
        axisTick: { show: false }, splitLine: { distance: -16, length: 16, lineStyle: { color: cssVar("--surface-1"), width: 2 } },
        axisLabel: { distance: 22, color: muted, fontSize: 10, formatter: (x: number) => (x === min || x === max || Math.abs(x - (min + max) / 2) < 1e-9 ? f(x) : "") },
        title: { ...status, offsetCenter: [0, "34%"] },
        detail: { valueAnimation: true, offsetCenter: [0, "8%"], fontSize: 26, fontWeight: 500, color: ink, formatter: (x: number) => f(x) },
        data: [{ value: value ?? 0, name: z?.label ? `● ${z.label}` : "" }],
      }];
      if (v.target !== undefined) series.push({
        type: "gauge", min, max, startAngle: 200, endAngle: -20, radius: "92%", center: ["50%", "62%"],
        axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, detail: { show: false }, title: { show: false },
        pointer: { icon: "rect", length: "18%", width: 3, offsetCenter: [0, "-80%"], itemStyle: { color: SEMANTIC.neutral } },
        data: [{ value: v.target }],
      });
      return { height: 230, option: { ...base, tooltip: tip, series } };
    }

    if (v.type === "bullet") {
      const value = aggregateOne(rows, v.y, agg);
      const { min, max } = scale(v, value);
      const zones = v.colors?.mode === "zones" ? v.colors.zones ?? [] : [];
      const fill = zoneOf(value ?? min, zones)?.color ?? v.colors?.color ?? PALETTE[0];
      return {
        height: 140,
        option: {
          ...base,
          tooltip: { ...L.tooltip, formatter: () => tipRows(v.title, [{ color: fill, name: "القيمة", value: f(value) }, ...(v.target !== undefined ? [{ color: ink, name: "المستهدف", value: f(v.target) }] : [])]) },
          grid: { top: 10, bottom: 28, left: 12, right: 12, containLabel: true },
          xAxis: { type: "value", min, max, inverse: true, splitLine: { show: false }, axisLabel: { color: muted, formatter: (x: number) => f(x) } },
          yAxis: { type: "category", data: [""], axisLine: { show: false }, axisTick: { show: false } },
          series: [{
            type: "bar", data: [value], barWidth: 18, itemStyle: { color: fill, borderRadius: [4, 0, 0, 4] },
            label: { show: true, position: "insideLeft", color: textOn(fill), fontWeight: 600, formatter: (p: { value: number }) => f(p.value) },
            markArea: zones.length ? { silent: true, data: zones.map((z, i) => [{ xAxis: i === 0 ? min : zones[i - 1].to, itemStyle: { color: z.color, opacity: 0.18 } }, { xAxis: z.to }]) } : undefined,
            markLine: v.target !== undefined ? { silent: true, symbol: "none", lineStyle: { color: ink, width: 3, type: "solid" }, label: { formatter: `المستهدف ${f(v.target)}`, color: ink, position: "end" }, data: [{ xAxis: v.target }] } : undefined,
          }],
        },
      };
    }

    if (v.type === "histogram") {
      const vals = rows.map((r) => toNum(r[v.y!])).filter((x): x is number => x !== null);
      const s = numStats(vals);
      const k = Math.min(20, Math.max(5, Math.ceil(Math.log2(vals.length || 1) + 1)));
      const raw = (s.max - s.min) / k || 1;
      const mag = 10 ** Math.floor(Math.log10(raw));
      const w = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? raw;
      const start = Math.floor(s.min / w) * w;
      const n = Math.max(1, Math.ceil((s.max - start) / w + 1e-9));
      const counts = Array(n).fill(0);
      for (const x of vals) counts[Math.min(n - 1, Math.floor((x - start) / w))]++;
      const labels = counts.map((_, i) => `${f(start + i * w)}–${f(start + (i + 1) * w)}`);
      return {
        height: 280,
        option: {
          ...base,
          tooltip: { ...L.tooltip, trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: alpha("#94a3b8", 0.12) } }, formatter: (p: { dataIndex: number; value: number }[]) => tipRows(labels[p[0].dataIndex], [{ color: v.colors?.color ?? PALETTE[0], name: "عدد القيم", value: String(p[0].value) }]) },
          grid: { top: 28, bottom: 8, left: 8, right: 8, containLabel: true },
          xAxis: { type: "category", data: labels, inverse: true, axisLine: { show: false }, axisLabel: { ...L.axisLabel, hideOverlap: true }, axisTick: { show: false } },
          yAxis: { type: "value", position: "right", axisLine: { show: false }, axisTick: { show: false }, splitNumber: 4, splitLine: L.split, axisLabel: L.axisLabel },
          series: [{ type: "bar", data: counts, barCategoryGap: "8%", itemStyle: { color: grad(v.colors?.color ?? PALETTE[0], "v", 0.95, 0.7), borderRadius: [6, 6, 0, 0] } }],
          graphic: [{ type: "text", right: 8, top: 0, style: { text: `الوسيط ${f(s.median)} · المتوسط ${f(s.mean)} · ${s.count} قيمة`, fill: muted, fontSize: 11 } }],
        },
      };
    }

    if (v.type === "box") {
      const groups = new Map<string, number[]>();
      for (const r of rows) {
        const y = toNum(r[v.y!]);
        if (y === null) continue;
        const k = String(r[v.x!] ?? "—");
        (groups.get(k) ?? groups.set(k, []).get(k)!).push(y);
      }
      const cats = [...groups.keys()].sort((a, b) => quantile([...groups.get(b)!].sort((m, n) => m - n), 0.5) - quantile([...groups.get(a)!].sort((m, n) => m - n), 0.5)).slice(0, 15);
      const boxes: number[][] = [], outs: [number, number][] = [];
      cats.forEach((c, i) => {
        const s = [...groups.get(c)!].sort((a, b) => a - b);
        const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1;
        const lo = s.find((x) => x >= q1 - 1.5 * iqr) ?? s[0], hi = [...s].reverse().find((x) => x <= q3 + 1.5 * iqr) ?? s[s.length - 1];
        boxes.push([lo, q1, quantile(s, 0.5), q3, hi]);
        s.filter((x) => x < lo || x > hi).forEach((x) => outs.push([i, x]));
      });
      return {
        height: Math.max(260, cats.length * 30 + 60),
        option: {
          ...base,
          tooltip: { ...L.tooltip, trigger: "item", formatter: (p: { seriesType: string; name: string; value: number[] }) => p.seriesType === "boxplot" ? `${p.name}<br/>الأدنى ${f(p.value[1])}<br/>الربيع الأول ${f(p.value[2])}<br/><b>الوسيط ${f(p.value[3])}</b><br/>الربيع الثالث ${f(p.value[4])}<br/>الأعلى ${f(p.value[5])}` : `قيمة متطرفة ${f(p.value[1])}` },
          grid: { top: 10, bottom: 10, left: 8, right: 8, containLabel: true },
          yAxis: { type: "category", data: cats, inverse: true, position: "right", axisLine: { show: false }, axisLabel: { ...L.axisLabel, color: ink }, axisTick: { show: false } },
          xAxis: { type: "value", inverse: true, scale: true, axisLine: { show: false }, axisTick: { show: false }, splitLine: L.split, axisLabel: { ...L.axisLabel, formatter: (x: number) => f(x) } },
          series: [
            { type: "boxplot", data: boxes, boxWidth: [8, 22], itemStyle: { color: alpha(PALETTE[0], 0.18), borderColor: PALETTE[0], borderWidth: 1.5 } },
            { type: "scatter", data: outs.map(([i, x]) => [x, i]), symbolSize: 7, itemStyle: { color: alpha(SEMANTIC.bad, 0.7), borderColor: L.surface, borderWidth: 1 } },
          ],
        },
      };
    }

    // treemap
    const g = aggregateBy(rows, { ...v, sort: "desc" }, columns);
    const data = g.categories.map((c, i) => ({ name: c, value: g.series[0]?.data[i] ?? 0, itemStyle: { color: colorFor(c) } }));
    const total = data.reduce((a, d) => a + (d.value ?? 0), 0) || 1;
    return {
      height: 300,
      option: {
        ...base,
        tooltip: { ...L.tooltip, formatter: (p: { name: string; value: number; color: string }) => tipRows(p.name, [{ color: p.color, name: `${fmtNumber((p.value / total) * 100, 1)}٪`, value: f(p.value) }]) },
        series: [{
          type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, left: 0, top: 0, right: 0, bottom: 0,
          itemStyle: { borderColor: L.surface, borderWidth: 3, gapWidth: 3, borderRadius: 10 },
          label: { show: true, position: "insideTopRight", padding: [8, 10], formatter: (p: { name: string; value: number }) => `{n|${p.name}}\n{p|${fmtNumber((p.value / total) * 100, 0)}٪}`, rich: { n: { color: "#fff", fontSize: 12, fontWeight: 500, lineHeight: 18 }, p: { color: "rgba(255,255,255,.85)", fontSize: 18, fontWeight: 600, lineHeight: 24 } } },
          upperLabel: { show: false },
          data,
        }],
      },
    };
  }, [v, rows, columns]);
  return <EChart option={option} height={height} ariaLabel={v.title} />;
}
