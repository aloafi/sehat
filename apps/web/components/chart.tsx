"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, BoxplotChart, GaugeChart, HeatmapChart, LineChart, PieChart, ScatterChart, TreemapChart } from "echarts/charts";
import { GraphicComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([LineChart, BarChart, PieChart, ScatterChart, HeatmapChart, GaugeChart, BoxplotChart, TreemapChart, GridComponent, LegendComponent, TooltipComponent, MarkLineComponent, MarkAreaComponent, GraphicComponent, VisualMapComponent, SVGRenderer]);

/** Google data-viz palette: distinct hues, readable on white and dark. */
export const PALETTE = ["#1a73e8", "#e8710a", "#12b5cb", "#d93025", "#9334e6", "#188038", "#f9ab00", "#e52592", "#5f6368", "#7cb342", "#a142f4", "#00897b"];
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

export function EChart({ option, height = 280, ariaLabel }: { option: EChartsCoreOption; height?: number; ariaLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    inst.current = echarts.init(ref.current, undefined, { renderer: "svg" });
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

export function baseTextStyle() {
  return { fontFamily: "Roboto, Noto Sans Arabic, system-ui, sans-serif", color: cssVar("--muted"), fontSize: 12 };
}
