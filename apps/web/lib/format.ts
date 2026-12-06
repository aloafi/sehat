import type { Kpi } from "./types";

const LOCALE = "ar-SA-u-nu-latn-ca-gregory";

export function fmtNumber(v: number | null | undefined, decimals = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
}

export function fmtCompact(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 }).format(v);
}

export const unitLabel: Record<Kpi["unit"], string> = {
  percent: "٪",
  count: "",
  days: "يوم",
  minutes: "دقيقة",
  per_1000: "لكل 1000",
  score: "من 100",
};

export function fmtKpi(kpi: Kpi, v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  if (kpi.unit === "count" && Math.abs(v) >= 100000) return fmtCompact(v);
  const s = fmtNumber(v, kpi.decimals);
  return kpi.unit === "percent" ? `${s}٪` : s;
}

const validYm = (p: string | null | undefined) => typeof p === "string" && /^\d{4}-\d{2}/.test(p);

export function periodLabel(p: string, style: "long" | "short" = "long"): string {
  if (!validYm(p)) return p || "—";
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat(LOCALE, { month: style === "long" ? "long" : "short", year: "numeric", timeZone: "UTC" }).format(d);
}

export function monthShort(p: string): string {
  if (!validYm(p)) return p || "—";
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat(LOCALE, { month: "short", timeZone: "UTC" }).format(d);
}

export function fmtDateTime(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short" }).format(d);
}

export function prevPeriod(p: string): string {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type Status = "good" | "warn" | "bad" | "none";

/** Target status. Display-only comparison; aggregation happens in the database. */
export function kpiStatus(kpi: Kpi, v: number | null): Status {
  if (v === null || kpi.target === null) return "none";
  const t = kpi.target;
  if (kpi.direction === "higher_better") {
    if (v >= t) return "good";
    if (v >= t * 0.95) return "warn";
    return "bad";
  }
  if (v <= t) return "good";
  if (v <= t * 1.1) return "warn";
  return "bad";
}

export const statusLabel: Record<Status, string> = {
  good: "على المستهدف",
  warn: "قريب من المستهدف",
  bad: "بعيد عن المستهدف",
  none: "بلا مستهدف",
};

/** Is a change an improvement given the KPI direction? */
export function isImprovement(kpi: Kpi, delta: number): boolean | null {
  if (delta === 0) return null;
  return kpi.direction === "higher_better" ? delta > 0 : delta < 0;
}
