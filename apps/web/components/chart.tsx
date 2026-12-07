"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, BoxplotChart, GaugeChart, HeatmapChart, LineChart, PieChart, ScatterChart, TreemapChart } from "echarts/charts";
import { GraphicComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([LineChart, BarChart, PieChart, ScatterChart, HeatmapChart, GaugeChart, BoxplotChart, TreemapChart, GridComponent, LegendComponent, TooltipComponent, MarkLineComponent, MarkPointComponent, MarkAreaComponent, GraphicComponent, VisualMapComponent, SVGRenderer]);

/** Modern, calm palette: clearly distinct hues of similar weight; red/green kept for status meaning. */
export const PALETTE = ["#3b6cf6", "#14b8a6", "#f59e0b", "#a855f7", "#ec4899", "#0ea5e9", "#f97316", "#64748b", "#84cc16", "#6366f1", "#06b6d4", "#e879f9"];
/** Same category → same colour everywhere on the dashboard. */
export function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function cssVar(name: string): string {
  if (typeof window === "undefined") return "#000";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#000";
}

export type ChartClick = { name: string; seriesName?: string; dataIndex: number; componentType: string; seriesType?: string };

export function EChart({ option, height = 280, ariaLabel, onPick }: { option: EChartsCoreOption; height?: number; ariaLabel: string; onPick?: (p: ChartClick) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    if (!ref.current) return;
    inst.current = echarts.init(ref.current, undefined, { renderer: "svg" });
    inst.current.on("click", (p) => pickRef.current?.(p as unknown as ChartClick));
    const ro = new ResizeObserver(() => inst.current?.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      inst.current?.dispose();
      inst.current = null;
    };
  }, []);

  useEffect(() => {
    inst.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={ref} style={{ height, width: "100%", direction: "ltr" }} role="img" aria-label={ariaLabel} />;
}

/** rgba() from a hex colour. */
export function alpha(hex: string, a: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
/** Soft vertical (or horizontal) gradient fill used for bars and areas. */
export function grad(color: string, dir: "v" | "h" = "v", from = 1, to = 0.72) {
  const stops = [{ offset: 0, color: alpha(color, from) }, { offset: 1, color: alpha(color, to) }];
  return new echarts.graphic.LinearGradient(dir === "h" ? 1 : 0, 0, 0, dir === "v" ? 1 : 0, stops);
}
export function areaGrad(color: string, top = 0.28) {
  return new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(color, top) }, { offset: 1, color: alpha(color, 0) }]);
}

/** Shared look: floating card tooltips, hairline grids, no axis chrome, gentle motion. */
export function look() {
  const ink = cssVar("--ink"), muted = cssVar("--muted"), outline = cssVar("--outline"), surface = cssVar("--surface-1");
  const dark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const tooltip = {
    backgroundColor: surface, borderWidth: 0, padding: [10, 14],
    textStyle: { color: ink, fontSize: 12, fontFamily: baseTextStyle().fontFamily },
    extraCssText: `border-radius:12px;box-shadow:0 8px 24px ${dark ? "rgba(0,0,0,.5)" : "rgba(15,23,42,.14)"};direction:rtl;text-align:right;`,
  };
  return {
    ink, muted, outline, surface,
    anim: { animationDuration: 650, animationEasing: "cubicOut" as const, animationDurationUpdate: 450 },
    tooltip,
    axisLabel: { color: muted, fontSize: 11, margin: 10 },
    split: { lineStyle: { color: alpha(outline.startsWith("#") ? outline : "#c4c7c5", 0.7), width: 1 } },
    legend: { icon: "circle", itemWidth: 8, itemHeight: 8, itemGap: 14, textStyle: { color: muted, fontSize: 11 } },
  };
}
/** Tooltip body: title then one row per series with a colour dot and a right-aligned value. */
export function tipRows(title: string, rows: { color: string; name: string; value: string }[]) {
  const r = rows.map((x) => `<div style="display:flex;align-items:center;gap:8px;justify-content:space-between;min-width:150px;margin-top:4px"><span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:50%;background:${x.color}"></span>${x.name}</span><b style="font-variant-numeric:tabular-nums">${x.value}</b></div>`).join("");
  return `<div style="font-weight:600;margin-bottom:2px">${title}</div>${r}`;
}

export function baseTextStyle() {
  return { fontFamily: "Roboto, Noto Sans Arabic, system-ui, sans-serif", color: cssVar("--muted"), fontSize: 12 };
}
