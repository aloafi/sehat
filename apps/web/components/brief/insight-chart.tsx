"use client";

/**
 * Consulting-grade charts for findings: Pareto with cumulative curve, change bridge (waterfall),
 * annotated trend (fit line, average, peak and low), ranked bars with average/target lines,
 * movers and status mix. Every value drawn comes from the findings engine.
 */
import { useMemo } from "react";
import type { ChartData, Tone } from "@/lib/cortex/findings";
import { fmtVal, fmtPct } from "@/lib/cortex/findings";
import { periodLabel } from "@/lib/format";
import { EChart, PALETTE, alpha, areaGrad, baseTextStyle, grad, look, tipRows } from "../chart";

export type Theme = "light" | "dark";
const UP = "#14b8a6", DOWN = "#f97316", GOOD = "#22c55e", BAD = "#ef4444", MAIN = PALETTE[0], DIM = "#94a3b8";

function palette(theme: Theme) {
  const L = look();
  if (theme === "light") return { ...L, label: L.muted, strong: L.ink, grid: L.split.lineStyle.color };
  return { ...L, label: "rgba(226,232,240,.78)", strong: "#f8fafc", grid: "rgba(148,163,184,.18)", tooltip: { ...L.tooltip, backgroundColor: "#0f172a", textStyle: { ...L.tooltip.textStyle, color: "#f8fafc" } } };
}

const short = (s: string, n = 16) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const pLabel = (p: string) => (/^\d{4}-\d{2}$/.test(p) ? periodLabel(p, "short") : p);

export function InsightChart({ data, theme = "light", height = 300, tone }: { data: ChartData; theme?: Theme; height?: number; tone?: Tone }) {
  const option = useMemo(() => build(data, palette(theme), tone), [data, theme, tone]);
  if (!option) return null;
  return <EChart option={option} height={height} ariaLabel="رسم الاستنتاج" />;
}

type P = ReturnType<typeof palette>;

function build(d: ChartData, c: P, tone?: Tone) {
  const base = { textStyle: { ...baseTextStyle(), color: c.label }, ...c.anim };
  const axisLabel = { color: c.label, fontSize: 11 };
  const split = { lineStyle: { color: c.grid } };
  const val = { type: "value" as const, axisLabel: { ...axisLabel, formatter: (v: number) => fmtVal(v) }, splitLine: split };

  if (d.kind === "trend") {
    const cats = d.points.map((p) => pLabel(p.period));
    const col = tone === "bad" ? BAD : tone === "good" ? UP : MAIN;
    return {
      ...base, grid: { top: 34, right: 18, bottom: 28, left: 52 },
      tooltip: { ...c.tooltip, trigger: "axis", formatter: (ps: { axisValueLabel: string; seriesName: string; value: number; color: string }[]) => tipRows(ps[0].axisValueLabel, ps.map((p) => ({ color: p.color, name: p.seriesName, value: fmtVal(p.value) }))) },
      xAxis: { type: "category", data: cats, boundaryGap: false, axisLabel, axisLine: { lineStyle: { color: c.grid } }, axisTick: { show: false } },
      yAxis: { ...val, scale: true },
      series: [
        {
          name: "القيمة", type: "line", data: d.points.map((p) => p.value), smooth: 0.35, symbol: "circle", symbolSize: 6, lineStyle: { width: 3, color: col }, itemStyle: { color: col }, areaStyle: { color: areaGrad(col, 0.3) },
          markPoint: {
            symbol: "pin", symbolSize: 44, label: { color: "#fff", fontSize: 10, formatter: (p: { value: number }) => fmtVal(p.value) },
            data: [
              { name: "الذروة", coord: [pLabel(d.max.period), d.max.value], value: d.max.value, itemStyle: { color: col } },
              { name: "الأدنى", coord: [pLabel(d.min.period), d.min.value], value: d.min.value, itemStyle: { color: DIM }, symbolRotate: 180, label: { offset: [0, 8], color: "#fff", fontSize: 10, formatter: (p: { value: number }) => fmtVal(p.value) } },
            ],
          },
          markLine: { silent: true, symbol: "none", lineStyle: { color: c.label, type: "dotted", width: 1 }, label: { color: c.label, formatter: `المتوسط ${fmtVal(d.avg)}`, position: "insideEndTop", fontSize: 10 }, data: [{ yAxis: d.avg }] },
        },
        { name: "الاتجاه", type: "line", data: d.fit, symbol: "none", lineStyle: { width: 1.5, type: "dashed", color: alpha(col, 0.8) }, tooltip: { show: false } },
      ],
    };
  }

  if (d.kind === "pareto") {
    const cats = d.items.map((x) => short(x.name));
    return {
      ...base, grid: { top: 30, right: 44, bottom: 54, left: 52 },
      tooltip: { ...c.tooltip, trigger: "axis", formatter: (ps: { dataIndex: number }[]) => { const x = d.items[ps[0].dataIndex]; return tipRows(x.name, [{ color: MAIN, name: "القيمة", value: fmtVal(x.value) }, { color: "#f59e0b", name: "الحصة", value: fmtPct((x.value / d.total) * 100) }, { color: c.label, name: "التراكمي", value: fmtPct(x.cum) }]); } },
      xAxis: { type: "category", data: cats, axisLabel: { ...axisLabel, rotate: cats.length > 6 ? 35 : 0, interval: 0 }, axisTick: { show: false }, axisLine: { lineStyle: { color: c.grid } } },
      yAxis: [val, { type: "value", max: 100, min: 0, axisLabel: { ...axisLabel, formatter: "{value}٪" }, splitLine: { show: false } }],
      series: [
        { name: "القيمة", type: "bar", barMaxWidth: 34, data: d.items.map((x, i) => ({ value: x.value, itemStyle: { color: grad(i < d.k80 ? MAIN : DIM), borderRadius: [6, 6, 0, 0] } })) },
        {
          name: "التراكمي", type: "line", yAxisIndex: 1, data: d.items.map((x) => Math.round(x.cum * 10) / 10), smooth: 0.2, symbol: "circle", symbolSize: 6, lineStyle: { width: 2.5, color: "#f59e0b" }, itemStyle: { color: "#f59e0b" },
          markLine: { silent: true, symbol: "none", lineStyle: { color: "#f59e0b", type: "dashed" }, label: { formatter: "80٪", color: "#f59e0b", fontSize: 10 }, data: [{ yAxis: 80 }] },
        },
      ],
    };
  }

  if (d.kind === "waterfall") {
    const labels = [d.start.label, ...d.steps.map((s) => short(s.name, 14)), d.end.label];
    const base2: (number | string)[] = [], up: (number | string)[] = [], down: (number | string)[] = [], ends: (number | string)[] = [];
    let run = d.start.value;
    base2.push(0); ends.push(d.start.value); up.push("-"); down.push("-");
    for (const s of d.steps) {
      const lo = s.delta >= 0 ? run : run + s.delta;
      base2.push(lo); ends.push("-");
      up.push(s.delta >= 0 ? s.delta : "-"); down.push(s.delta < 0 ? -s.delta : "-");
      run += s.delta;
    }
    base2.push(0); ends.push(d.end.value); up.push("-"); down.push("-");
    const lows = base2.filter((x): x is number => typeof x === "number" && x > 0);
    const min = Math.min(d.start.value, d.end.value, ...(lows.length ? lows : [0]));
    const floor = min > 0 ? Math.max(0, min - (Math.max(d.start.value, d.end.value) - min) * 0.6) : undefined;
    return {
      ...base, grid: { top: 26, right: 18, bottom: 54, left: 56 },
      tooltip: { ...c.tooltip, trigger: "axis", formatter: (ps: { dataIndex: number }[]) => { const i = ps[0].dataIndex; if (i === 0) return tipRows(d.start.label, [{ color: MAIN, name: "البداية", value: fmtVal(d.start.value) }]); if (i === labels.length - 1) return tipRows(d.end.label, [{ color: MAIN, name: "النهاية", value: fmtVal(d.end.value) }]); const s = d.steps[i - 1]; return tipRows(s.name, [{ color: s.delta >= 0 ? UP : DOWN, name: "التغير", value: `${s.delta >= 0 ? "+" : "−"}${fmtVal(Math.abs(s.delta))}` }]); } },
      xAxis: { type: "category", data: labels, axisLabel: { ...axisLabel, rotate: labels.length > 6 ? 30 : 0, interval: 0 }, axisTick: { show: false }, axisLine: { lineStyle: { color: c.grid } } },
      yAxis: { ...val, min: floor !== undefined ? Math.floor(floor) : undefined },
      series: [
        { type: "bar", stack: "w", data: base2.map((v) => (typeof v === "number" && floor !== undefined ? Math.max(v, floor) : v)), itemStyle: { color: "transparent" }, emphasis: { disabled: true }, tooltip: { show: false } },
        { name: "البداية/النهاية", type: "bar", stack: "w", barMaxWidth: 40, data: ends.map((v) => (typeof v === "number" && floor !== undefined ? v - floor : v)), itemStyle: { color: grad(MAIN), borderRadius: 6 }, label: { show: true, position: "top", color: c.strong, fontSize: 11, fontWeight: 600, formatter: (p: { dataIndex: number }) => fmtVal(p.dataIndex === 0 ? d.start.value : d.end.value) } },
        { name: "زيادة", type: "bar", stack: "w", barMaxWidth: 40, data: up, itemStyle: { color: grad(UP), borderRadius: 6 }, label: { show: true, position: "top", color: UP, fontSize: 11, formatter: (p: { value: number }) => `+${fmtVal(p.value)}` } },
        { name: "نقص", type: "bar", stack: "w", barMaxWidth: 40, data: down, itemStyle: { color: grad(DOWN), borderRadius: 6 }, label: { show: true, position: "bottom", color: DOWN, fontSize: 11, formatter: (p: { value: number }) => `−${fmtVal(p.value)}` } },
      ],
    };
  }

  if (d.kind === "movers") {
    const items = [...d.items].reverse();
    return {
      ...base, grid: { top: 16, right: 110, bottom: 24, left: 30 },
      tooltip: { ...c.tooltip, trigger: "axis", axisPointer: { type: "shadow" }, formatter: (ps: { dataIndex: number }[]) => { const x = items[ps[0].dataIndex]; return tipRows(x.name, [{ color: DIM, name: d.prevLabel, value: fmtVal(x.prev) }, { color: MAIN, name: d.curLabel, value: fmtVal(x.cur) }, { color: x.pct >= 0 ? UP : DOWN, name: "التغير", value: `${x.pct >= 0 ? "+" : "−"}${fmtPct(x.pct)}` }]); } },
      xAxis: { type: "value", axisLabel: { ...axisLabel, formatter: (v: number) => `${Math.round(v)}٪` }, splitLine: split },
      yAxis: { type: "category", data: items.map((x) => short(x.name, 18)), position: "right", axisLabel: { ...axisLabel, color: c.strong }, axisTick: { show: false }, axisLine: { show: false } },
      series: [{ type: "bar", barMaxWidth: 18, data: items.map((x) => ({ value: Math.round(x.pct * 10) / 10, itemStyle: { color: x.pct >= 0 ? UP : DOWN, borderRadius: 5 } })), label: { show: true, position: "outside", color: c.label, fontSize: 10, formatter: (p: { value: number }) => `${p.value >= 0 ? "+" : "−"}${fmtPct(p.value)}` } }],
    };
  }

  if (d.kind === "ranking") {
    const items = [...d.items].reverse();
    const known = d.direction === "higher" || d.direction === "lower";
    const meets = (v: number) => (d.target === undefined ? null : d.direction === "lower" ? v <= d.target : v >= d.target);
    const lines: object[] = [{ xAxis: d.avg, lineStyle: { color: c.label, type: "dotted" }, label: { formatter: `المتوسط ${fmtVal(d.avg)}`, color: c.label, fontSize: 10 } }];
    if (d.target !== undefined) lines.push({ xAxis: d.target, lineStyle: { color: "#f59e0b", type: "dashed", width: 2 }, label: { formatter: `المستهدف ${fmtVal(d.target)}`, color: "#f59e0b", fontSize: 10, position: "insideEndBottom" } });
    return {
      ...base, grid: { top: 26, right: 120, bottom: 24, left: 40 },
      tooltip: { ...c.tooltip, trigger: "axis", axisPointer: { type: "shadow" }, formatter: (ps: { dataIndex: number }[]) => { const x = items[ps[0].dataIndex]; return tipRows(x.name, [{ color: MAIN, name: "القيمة", value: fmtVal(x.value) }]); } },
      xAxis: { ...val, scale: d.items.length > 1 && d.target === undefined },
      yAxis: { type: "category", data: items.map((x) => short(x.name, 18)), position: "right", axisLabel: { ...axisLabel, color: c.strong }, axisTick: { show: false }, axisLine: { show: false } },
      series: [{
        type: "bar", barMaxWidth: 20,
        data: items.map((x) => {
          const m = meets(x.value);
          const color = m !== null ? (m ? GOOD : BAD) : known && x.name === d.best ? GOOD : known && x.name === d.worst ? BAD : MAIN;
          return { value: x.value, itemStyle: { color: grad(color, "h", 0.95, 0.6), borderRadius: 6 } };
        }),
        label: { show: true, position: "outside", color: c.strong, fontSize: 11, formatter: (p: { value: number }) => fmtVal(p.value) },
        markLine: { silent: true, symbol: "none", data: lines },
      }],
    };
  }

  if (d.kind === "status") {
    if (d.byDim) {
      const rows = [...d.byDim.rows].reverse();
      return {
        ...base, grid: { top: 16, right: 120, bottom: 24, left: 30 },
        tooltip: { ...c.tooltip, trigger: "axis", axisPointer: { type: "shadow" }, formatter: (ps: { dataIndex: number }[]) => { const x = rows[ps[0].dataIndex]; return tipRows(x.name, [{ color: GOOD, name: "النسبة", value: fmtPct(x.rate) }, { color: DIM, name: "السجلات", value: fmtVal(x.n) }]); } },
        xAxis: { type: "value", max: 100, axisLabel: { ...axisLabel, formatter: "{value}٪" }, splitLine: split },
        yAxis: { type: "category", data: rows.map((x) => short(x.name, 18)), position: "right", axisLabel: { ...axisLabel, color: c.strong }, axisTick: { show: false }, axisLine: { show: false } },
        series: [
          { type: "bar", stack: "s", barMaxWidth: 18, data: rows.map((x) => ({ value: Math.round(x.rate * 10) / 10, itemStyle: { color: x.rate >= 80 ? GOOD : x.rate >= 50 ? "#f59e0b" : BAD, borderRadius: [5, 0, 0, 5] } })), label: { show: true, position: "insideRight", color: "#fff", fontSize: 10, formatter: (p: { value: number }) => (p.value >= 12 ? fmtPct(p.value) : "") } },
          { type: "bar", stack: "s", barMaxWidth: 18, data: rows.map((x) => 100 - Math.round(x.rate * 10) / 10), itemStyle: { color: alpha(DIM, 0.25), borderRadius: [0, 5, 5, 0] }, tooltip: { show: false } },
        ],
      };
    }
    return {
      ...base,
      tooltip: { ...c.tooltip, trigger: "item", formatter: (p: { name: string; value: number; percent: number; color: string }) => tipRows(p.name, [{ color: p.color, name: "السجلات", value: `${fmtVal(p.value)} (${fmtPct(p.percent)})` }]) },
      legend: { ...c.legend, bottom: 0, textStyle: { color: c.label, fontSize: 11 } },
      series: [{ type: "pie", radius: ["52%", "76%"], center: ["50%", "45%"], itemStyle: { borderColor: "transparent", borderWidth: 2, borderRadius: 6 }, label: { show: false }, data: d.overall.map((x, i) => ({ name: x.name, value: x.count, itemStyle: { color: x.positive ? GOOD : PALETTE[(i + 1) % PALETTE.length] } })) }],
    };
  }

  if (d.kind === "kpi" && d.spark.length >= 2) {
    const col = tone === "bad" ? BAD : tone === "good" ? UP : MAIN;
    return {
      ...base, grid: { top: 6, right: 4, bottom: 4, left: 4 },
      tooltip: { ...c.tooltip, trigger: "axis", formatter: (ps: { dataIndex: number }[]) => { const x = d.spark[ps[0].dataIndex]; return tipRows(pLabel(x.period), [{ color: col, name: "", value: fmtVal(x.value) }]); } },
      xAxis: { type: "category", show: false, data: d.spark.map((x) => x.period), boundaryGap: false }, yAxis: { type: "value", show: false, scale: true },
      series: [{ type: "line", data: d.spark.map((x) => x.value), smooth: 0.4, showSymbol: false, lineStyle: { width: 2.5, color: col }, areaStyle: { color: areaGrad(col, 0.35) } }],
    };
  }
  return null;
}
