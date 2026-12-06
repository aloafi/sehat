"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, Target } from "lucide-react";
import { api } from "@/lib/api";
import type { Kpi, KpiValue, Org, UnitValue } from "@/lib/types";
import {
  fmtCompact,
  fmtKpi,
  fmtNumber,
  isImprovement,
  kpiStatus,
  monthShort,
  periodLabel,
  prevPeriod,
  statusLabel,
  unitLabel,
  type Status,
} from "@/lib/format";
import { Alert, PageHeader, Skeleton, SyntheticBanner } from "@/components/ui";
import { EChart, baseTextStyle, cssVar } from "@/components/chart";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";
import { AiBrief } from "@/components/ai-brief";

const additivityLabel: Record<Kpi["additivity"], string> = {
  additive: "تجميعي",
  semi_additive: "شبه تجميعي (يُجمع بين المنشآت لا عبر الزمن)",
  ratio: "نسبة: بسط ÷ مقام (يُعاد حسابها عند التجميع)",
  non_additive: "غير قابل للتجميع",
};

const statusStyle: Record<Status, string> = {
  good: "bg-good-bg text-good",
  warn: "bg-warn-bg text-warn",
  bad: "bg-bad-bg text-bad",
  none: "bg-surface-2 text-muted",
};

export default function Dashboard() {
  const { me } = useAuth();
  const [kpis, setKpis] = useState<Kpi[] | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [scope, setScope] = useState<string>("");
  const [values, setValues] = useState<KpiValue[] | null>(null);
  const [period, setPeriod] = useState<string>("");
  const [selected, setSelected] = useState<string>("");
  const [units, setUnits] = useState<UnitValue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const allowed = me ? can.viewData(me.roles) : false;

  useEffect(() => {
    if (!allowed) return;
    Promise.all([api.kpis(), api.orgs()])
      .then(([k, o]) => {
        setKpis(k);
        setOrgs(o);
        setSelected((s) => s || k[0]?.code || "");
      })
      .catch((e) => setError(e.message));
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    setValues(null);
    const today = new Date().toISOString().slice(0, 10);
    api
      .kpiValues("2000-01-01", today, scope || null)
      .then((v) => {
        setValues(v);
        const ps = [...new Set(v.map((x) => x.period))].sort();
        setPeriod((p) => (p && ps.includes(p) ? p : ps[ps.length - 1] ?? ""));
      })
      .catch((e) => setError(e.message));
  }, [scope, allowed]);

  useEffect(() => {
    if (!allowed || !period || !selected) return;
    setUnits(null);
    api
      .kpiByUnit(`${period}-01`, selected, scope || null)
      .then(setUnits)
      .catch((e) => setError(e.message));
  }, [period, selected, scope, allowed]);

  const periods = useMemo(() => [...new Set((values ?? []).map((v) => v.period))].sort().reverse(), [values]);
  const byKey = useMemo(() => {
    const m = new Map<string, KpiValue>();
    (values ?? []).forEach((v) => m.set(`${v.kpi}|${v.period}`, v));
    return m;
  }, [values]);
  const synthetic = (values ?? []).some((v) => v.synthetic);

  const clusters = orgs.filter((o) => o.type === "cluster");
  const scopeName = scope ? orgs.find((o) => o.code === scope)?.name : "الشبكة كاملة";

  const summary = useMemo(() => {
    const s = { good: 0, warn: 0, bad: 0 };
    (kpis ?? []).forEach((k) => {
      const st = kpiStatus(k, byKey.get(`${k.code}|${period}`)?.value ?? null);
      if (st !== "none") s[st]++;
    });
    return s;
  }, [kpis, byKey, period]);

  if (!allowed) {
    return (
      <Alert>لوحة القيادة متاحة لأدوار الاطلاع على البيانات. استخدمي القائمة للانتقال إلى الصفحات المتاحة لك.</Alert>
    );
  }

  const selKpi = kpis?.find((k) => k.code === selected);

  if (values && values.length === 0) {
    return (
      <div>
        <PageHeader title="مؤشرات الأداء" subtitle="لا توجد قيم منشورة بعد" />
        <Alert>لا توجد قيم مؤشرات معتمدة لهذا النطاق. ارفعي دفعة مؤشرات من «رفع البيانات ← مؤشرات بالقالب المعتمد»، وبعد اعتمادها تظهر هنا.</Alert>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="مؤشرات الأداء"
        subtitle={period ? `${scopeName} · ${periodLabel(period)}` : "جارٍ تحميل البيانات…"}
        actions={
          <>
            <label className="sr-only" htmlFor="scope">النطاق</label>
            <select id="scope" className="field w-auto min-w-[12rem]" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">الشبكة كاملة</option>
              {clusters.map((c) => (
                <optgroup key={c.code} label={c.name}>
                  <option value={c.code}>{c.name} (إجمالي)</option>
                  {orgs
                    .filter((o) => o.parent === c.code)
                    .map((h) => (
                      <option key={h.code} value={h.code}>{h.name}</option>
                    ))}
                </optgroup>
              ))}
            </select>
            <label className="sr-only" htmlFor="period">الفترة</label>
            <select id="period" className="field w-auto" value={period} onChange={(e) => setPeriod(e.target.value)} disabled={!periods.length}>
              {periods.map((p) => (
                <option key={p} value={p}>{periodLabel(p)}</option>
              ))}
            </select>
          </>
        }
      />

      {error && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}
      {synthetic && <SyntheticBanner />}

      {/* Summary strip */}
      {values && kpis && (
        <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
          {([
            ["good", "على المستهدف"],
            ["warn", "قريبة من المستهدف"],
            ["bad", "تحتاج تدخلاً"],
          ] as const).map(([k, label]) => (
            <div key={k} className={`rounded-2xl px-3 py-3 sm:px-5 sm:py-4 ${statusStyle[k]}`}>
              <p className="num text-2xl font-bold sm:text-3xl">{summary[k]}</p>
              <p className="mt-0.5 text-xs font-medium sm:text-sm">{label}</p>
            </div>
          ))}
        </div>
      )}

      {period && <AiBrief org={scope || null} period={period} />}

      {/* KPI cards */}
      <section aria-label="المؤشرات" className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {!values || !kpis
          ? Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-[168px]" />)
          : kpis.map((k) => {
              const cur = byKey.get(`${k.code}|${period}`);
              const prev = byKey.get(`${k.code}|${prevPeriod(period)}`);
              const v = cur?.value ?? null;
              const st = kpiStatus(k, v);
              const delta = v !== null && prev?.value != null ? v - prev.value : null;
              const imp = delta !== null ? isImprovement(k, Number(delta.toFixed(k.decimals + 1))) : null;
              const spark = periods
                .filter((p) => p <= period)
                .slice(0, 12)
                .reverse()
                .map((p) => byKey.get(`${k.code}|${p}`)?.value ?? null);
              const active = selected === k.code;
              return (
                <button
                  key={k.code}
                  onClick={() => {
                    setSelected(k.code);
                    setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                  }}
                  aria-pressed={active}
                  className={`card flex flex-col p-4 text-right transition hover:border-outline-strong sm:p-5 ${active ? "ring-2 ring-primary" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[0.72rem] text-muted">{k.category}</p>
                      <p className="mt-0.5 leading-snug font-semibold">{k.name}</p>
                    </div>
                    {(v !== null || k.target === null) && <span className={`chip shrink-0 ${statusStyle[st]}`}>{statusLabel[st]}</span>}
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      {cur?.not_aggregable ? (
                        <p className="text-sm font-medium text-muted">لا يُجمَّع — اختاري منشأة</p>
                      ) : cur?.suppressed ? (
                        <p className="text-sm font-medium text-muted">محجوب لصغر العدد</p>
                      ) : (
                        <p className="flex items-baseline gap-1.5">
                          <span className="num text-[1.9rem] leading-none font-bold">{fmtKpi(k, v)}</span>
                          {k.unit !== "percent" && unitLabel[k.unit] && <span className="text-xs text-muted">{unitLabel[k.unit]}</span>}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {delta !== null && (
                          <span
                            className={`inline-flex items-center gap-0.5 font-semibold ${imp === null ? "text-muted" : imp ? "text-good" : "text-bad"}`}
                            title="مقارنة بالشهر السابق"
                          >
                            {delta > 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : delta < 0 ? <ArrowDownRight className="size-3.5" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}
                            <span className="num">{fmtNumber(Math.abs(delta), k.decimals)}</span>
                            <span className="font-normal text-muted">{k.unit === "percent" ? "نقطة" : ""}</span>
                          </span>
                        )}
                        {k.target !== null && (
                          <span className="inline-flex items-center gap-1 text-muted">
                            <Target className="size-3.5" aria-hidden />
                            المستهدف <span className="num">{fmtKpi(k, k.target)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <Sparkline data={spark} status={st} />
                  </div>
                </button>
              );
            })}
      </section>

      {/* Detail */}
      {selKpi && values && (
        <section ref={detailRef} className="mt-8 scroll-mt-20" aria-label={`تفاصيل ${selKpi.name}`}>
          <div className="mb-4">
            <h2 className="text-xl font-bold">{selKpi.name}</h2>
            <p className="mt-1 text-sm text-muted">{selKpi.description}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="chip bg-surface-2 text-muted">{additivityLabel[selKpi.additivity]}</span>
              {selKpi.owner && <span className="chip bg-surface-2 text-muted">المالك: {selKpi.owner}</span>}
              <span className="chip bg-surface-2 text-muted">الإصدار {selKpi.version}</span>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-4 sm:p-5">
              <h3 className="mb-1 font-semibold">الاتجاه الشهري</h3>
              <p className="mb-2 text-xs text-muted">{scopeName}</p>
              <TrendChart kpi={selKpi} periods={[...periods].reverse()} byKey={byKey} />
            </div>
            <div className="card p-4 sm:p-5">
              <h3 className="mb-1 font-semibold">ترتيب المنشآت</h3>
              <p className="mb-2 text-xs text-muted">{periodLabel(period)} · الأفضل في الأعلى</p>
              {units ? <RankingChart kpi={selKpi} units={units} /> : <Skeleton className="h-[300px]" />}
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            تُحسب جميع القيم في قاعدة البيانات من البيانات المنشورة المعتمدة فقط. مؤشرات النسب يُعاد حسابها من البسط والمقام عند التجميع،
            وتُحجب القيم المبنية على أقل من 10 حالات حمايةً للخصوصية.
          </p>
        </section>
      )}
    </div>
  );
}

function Sparkline({ data, status }: { data: (number | null)[]; status: Status }) {
  const pts = data.filter((d): d is number => d !== null);
  if (pts.length < 2) return <div className="h-10 w-20 shrink-0 sm:w-24" />;
  const w = 96, h = 40, pad = 3;
  const min = Math.min(...pts), max = Math.max(...pts);
  const span = max - min || 1;
  const n = data.length;
  // RTL: oldest on the right, latest on the left
  const coords = data
    .map((d, i) => (d === null ? null : [w - pad - (i / (n - 1)) * (w - 2 * pad), h - pad - ((d - min) / span) * (h - 2 * pad)]))
    .filter(Boolean) as number[][];
  const path = coords.map((c, i) => `${i ? "L" : "M"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");
  const color = status === "good" ? "var(--good)" : status === "bad" ? "var(--bad)" : status === "warn" ? "var(--warn)" : "var(--primary)";
  const last = coords[coords.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-20 shrink-0 sm:w-24" aria-hidden>
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.8" fill={color} />
    </svg>
  );
}

function TrendChart({ kpi, periods, byKey }: { kpi: Kpi; periods: string[]; byKey: Map<string, KpiValue> }) {
  const option = useMemo(() => {
    const primary = cssVar("--primary");
    const outline = cssVar("--outline");
    const muted = cssVar("--muted");
    const gold = cssVar("--gold");
    const data = periods.map((p) => byKey.get(`${kpi.code}|${p}`)?.value ?? null);
    return {
      textStyle: baseTextStyle(),
      grid: { top: 16, bottom: 28, left: 8, right: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        formatter: (ps: { dataIndex: number; value: number | null }[]) => {
          const p = ps[0];
          return `${periodLabel(periods[p.dataIndex])}<br/><b>${fmtKpi(kpi, p.value)}</b>`;
        },
      },
      xAxis: {
        type: "category",
        inverse: true,
        data: periods.map(monthShort),
        axisLine: { lineStyle: { color: outline } },
        axisTick: { show: false },
        axisLabel: { color: muted, interval: "auto" },
      },
      yAxis: {
        type: "value",
        position: "right",
        scale: true,
        splitLine: { lineStyle: { color: outline, type: "dashed" } },
        axisLabel: { color: muted, formatter: (v: number) => (kpi.unit === "count" ? fmtCompact(v) : fmtNumber(v, kpi.decimals)) },
      },
      series: [
        {
          type: "line",
          data,
          smooth: 0.25,
          symbol: "circle",
          symbolSize: 6,
          connectNulls: false,
          lineStyle: { width: 2.5, color: primary },
          itemStyle: { color: primary },
          areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: primary + "33" }, { offset: 1, color: primary + "00" }] } },
          markLine:
            kpi.target !== null
              ? {
                  silent: true,
                  symbol: "none",
                  lineStyle: { color: gold, type: "dashed", width: 1.5 },
                  label: { formatter: `المستهدف ${fmtKpi(kpi, kpi.target)}`, color: gold, position: "insideEndTop" },
                  data: [{ yAxis: kpi.target }],
                }
              : undefined,
        },
      ],
    };
  }, [kpi, periods, byKey]);
  return <EChart option={option} height={300} ariaLabel={`اتجاه ${kpi.name} الشهري`} />;
}

function RankingChart({ kpi, units }: { kpi: Kpi; units: UnitValue[] }) {
  const option = useMemo(() => {
    const outline = cssVar("--outline");
    const muted = cssVar("--muted");
    const gold = cssVar("--gold");
    const colors: Record<Status, string> = { good: cssVar("--good"), warn: cssVar("--warn"), bad: cssVar("--bad"), none: cssVar("--primary") };
    const rows = units
      .filter((u) => u.value !== null)
      .sort((a, b) => (kpi.direction === "higher_better" ? (b.value ?? 0) - (a.value ?? 0) : (a.value ?? 0) - (b.value ?? 0)));
    return {
      textStyle: baseTextStyle(),
      grid: { top: 8, bottom: 8, left: 8, right: 8, containLabel: true },
      tooltip: { trigger: "item", formatter: (p: { name: string; value: number }) => `${p.name}<br/><b>${fmtKpi(kpi, p.value)}</b>` },
      xAxis: {
        type: "value",
        inverse: true,
        splitLine: { lineStyle: { color: outline, type: "dashed" } },
        axisLabel: { color: muted, formatter: (v: number) => fmtNumber(v, 0) },
      },
      yAxis: {
        type: "category",
        inverse: true,
        position: "right",
        data: rows.map((r) => r.name),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: outline } },
        axisLabel: { color: cssVar("--ink"), fontSize: 12 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 22,
          data: rows.map((r) => ({ value: r.value, itemStyle: { color: colors[kpiStatus(kpi, r.value)], borderRadius: [6, 0, 0, 6] } })),
          label: { show: true, position: "left", color: muted, formatter: (p: { value: number }) => fmtKpi(kpi, p.value) },
          markLine:
            kpi.target !== null
              ? { silent: true, symbol: "none", lineStyle: { color: gold, type: "dashed" }, label: { show: false }, data: [{ xAxis: kpi.target }] }
              : undefined,
        },
      ],
    };
  }, [kpi, units]);
  const h = Math.max(220, units.length * 38 + 30);
  return <EChart option={option} height={h} ariaLabel={`ترتيب المنشآت في ${kpi.name}`} />;
}
