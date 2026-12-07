/**
 * Executive findings engine. Pure and deterministic: the same rows always give the same findings.
 *
 * Every number in a finding is computed here. The AI later only rewrites the wording, and
 * `checkNumbers` rejects any sentence that carries a number that is not in these findings.
 */
import type { Direction, DsColumn } from "../types";
import { fmtCompact, fmtNumber, periodLabel } from "../format";
import { naturalAgg, profileDataset, toNum, type ColumnProfile, type DatasetProfile, type Row } from "./profile";

export type Tone = "good" | "bad" | "warn" | "neutral";
export type FindingKind = "headline" | "trend" | "concentration" | "mover" | "spread" | "target" | "status";

export type ChartData =
  | { kind: "kpi"; value: number | null; prev: number | null; changePct: number | null; spark: { period: string; value: number }[]; unit?: string; share?: boolean }
  | { kind: "trend"; points: { period: string; value: number }[]; fit: number[]; avg: number; max: { period: string; value: number }; min: { period: string; value: number } }
  | { kind: "pareto"; items: { name: string; value: number; cum: number }[]; total: number; k80: number }
  | { kind: "waterfall"; start: { label: string; value: number }; end: { label: string; value: number }; steps: { name: string; delta: number }[] }
  | { kind: "movers"; items: { name: string; prev: number; cur: number; pct: number }[]; prevLabel: string; curLabel: string }
  | { kind: "ranking"; items: { name: string; value: number }[]; avg: number; target?: number; direction: Direction; best?: string; worst?: string }
  | { kind: "status"; overall: { name: string; count: number; positive: boolean }[]; byDim?: { dim: string; rows: { name: string; rate: number; n: number }[] } };

export type Finding = {
  id: string;
  kind: FindingKind;
  tone: Tone;
  /** 0–100: how much this matters to a decision maker (size of effect × reliability). */
  impact: number;
  /** One full sentence that states the conclusion (an "action title"), with its numbers. */
  title: string;
  detail: string;
  caveat?: string;
  /** Columns this finding was computed from (display names), for the insight network. */
  uses: string[];
  measure?: string;
  dimension?: string;
  facts: Record<string, number>;
  chart: ChartData;
};

export type Brief = {
  name: string;
  rows: number;
  period?: { first: string; last: string; n: number };
  quality: number;
  kpis: Finding[];
  insights: Finding[];
  caveats: string[];
  columns: { name: string; role: "measure" | "dimension" | "time" | "status" }[];
};

/* ------------------------------------------------------------------ formatting */

export const fmtVal = (v: number | null | undefined) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 100000) return fmtCompact(v);
  return fmtNumber(v, Math.abs(v) < 100 && !Number.isInteger(round(v, 1)) ? 1 : 0);
};
export const fmtPct = (v: number) => `${fmtNumber(Math.abs(v), Math.abs(v) < 10 && !Number.isInteger(round(v, 1)) ? 1 : 0)}٪`;
/** Signed numbers are wrapped in a left-to-right isolate so the sign stays in front of the digits inside Arabic text. */
const ltr = (s: string) => `\u2066${s}\u2069`;
const signed = (v: number) => ltr(`${v >= 0 ? "+" : "−"}${fmtVal(Math.abs(v))}`);
const signedPct = (v: number) => ltr(`${v >= 0 ? "+" : "−"}${fmtPct(v)}`);
const q = (s: string) => `«${s}»`;
export const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

/* ------------------------------------------------------------------ aggregation */

type Agg = "sum" | "avg" | "count";
type Measure = { key: string | null; display: string; agg: Agg; direction: Direction; unit?: string; target?: number; rate: boolean };

const isYm = (s: string) => /^\d{4}-\d{2}/.test(s);
const keyOf = (v: unknown, date: boolean): string | null => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const s = String(v).trim();
  if (date) return isYm(s) ? s.slice(0, 7) : null;
  return s;
};

function reduce(vals: number[], agg: Agg, n: number): number | null {
  if (agg === "count") return n;
  if (!vals.length) return null;
  const s = vals.reduce((a, b) => a + b, 0);
  return agg === "sum" ? s : s / vals.length;
}

function value(rows: Row[], m: Measure): number | null {
  if (!m.key) return rows.length;
  const vals: number[] = [];
  for (const r of rows) { const x = toNum(r[m.key]); if (x !== null) vals.push(x); }
  return reduce(vals, m.agg, rows.length);
}

/** Value of a measure per key (category or YYYY-MM), with the number of rows behind each. */
export function groupValues(rows: Row[], keyCol: string, date: boolean, m: Measure): Map<string, { v: number; n: number }> {
  const acc = new Map<string, { vals: number[]; n: number }>();
  for (const r of rows) {
    const k = keyOf(r[keyCol], date);
    if (k === null) continue;
    const a = acc.get(k) ?? { vals: [], n: 0 };
    a.n++;
    if (m.key) { const x = toNum(r[m.key]); if (x !== null) a.vals.push(x); }
    acc.set(k, a);
  }
  const out = new Map<string, { v: number; n: number }>();
  for (const [k, a] of acc) { const v = reduce(a.vals, m.agg, a.n); if (v !== null) out.set(k, { v, n: a.n }); }
  return out;
}

/** Ordinary least squares on 0..n-1. */
export function linearFit(ys: number[]) {
  const n = ys.length;
  const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  ys.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) ** 2; syy += (y - my) ** 2; });
  const slope = sxx ? sxy / sxx : 0;
  const icept = my - slope * mx;
  const r2 = syy ? (sxy * sxy) / (sxx * syy) : 0;
  return { slope, icept, r2, fit: ys.map((_, i) => icept + slope * i) };
}

const pctChange = (cur: number, prev: number) => (prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100);
const toneOf = (delta: number, dir: Direction): Tone => (dir === "higher" ? (delta >= 0 ? "good" : "bad") : dir === "lower" ? (delta <= 0 ? "good" : "bad") : "neutral");
const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ selection of columns */

function measuresOf(p: DatasetProfile): Measure[] {
  const ms = p.columns
    .filter((c) => c.physical === "number" && c.role === "measure" && (c.stats?.count ?? 0) >= 3)
    .sort((a, b) => b.quality.score - a.quality.score)
    .slice(0, 3)
    .map((c): Measure => {
      const agg = naturalAgg(c);
      return { key: c.name, display: c.display, agg, direction: c.direction, unit: c.unit, target: c.target ?? targetFromColumn(p, c), rate: agg === "avg" };
    });
  return ms.length ? ms : [{ key: null, display: "عدد السجلات", agg: "count", direction: "neutral", rate: false }];
}

function targetFromColumn(p: DatasetProfile, m: ColumnProfile): number | undefined {
  const t = p.columns.find((c) => c.role === "target" && c.physical === "number" && c.stats && c.stats.count > 0);
  if (!t?.stats || t.stats.min !== t.stats.max) return undefined; // only a single constant target is unambiguous
  return m.semantic.kind === t.semantic.kind || p.columns.filter((c) => c.role === "measure").length === 1 ? t.stats.min : undefined;
}

/** Dimensions safe to name in a brief: few distinct values, never near-unique (names, ids). */
function dimsOf(p: DatasetProfile): ColumnProfile[] {
  return p.columns
    .filter((c) => c.physical === "category" && c.role === "dimension" && c.distinct >= 2 && c.distinct <= 60 && c.distinct <= Math.max(3, p.rows * 0.6))
    .sort((a, b) => Number(a.semantic.kind === "status") - Number(b.semantic.kind === "status") || Math.abs(a.distinct - 8) - Math.abs(b.distinct - 8))
    .slice(0, 3);
}

/* ------------------------------------------------------------------ the engine */

export function buildBrief(name: string, rows: Row[], columns: DsColumn[], profile?: DatasetProfile): Brief {
  const p = profile ?? profileDataset(rows, columns);
  const ms = measuresOf(p);
  const ds = dimsOf(p).filter((d) => d.semantic.kind !== "status");
  const statuses = p.columns.filter((c) => c.physical === "category" && c.semantic.kind === "status" && c.distinct >= 2 && c.distinct <= 12);
  const t = p.columns.find((c) => c.physical === "date" && c.role === "time" && (c.temporal?.periods ?? 0) >= 2);
  const out: Finding[] = [];
  const kpis: Finding[] = [];
  const caveats: string[] = [];

  // periods (months) and whether the last one looks incomplete
  let periods: string[] = [];
  let partialLast = false;
  if (t) {
    const n = groupValues(rows, t.name, true, { key: null, display: "", agg: "count", direction: "neutral", rate: false });
    periods = [...n.keys()].sort();
    if (periods.length >= 4) {
      const counts = periods.slice(0, -1).map((k) => n.get(k)!.n).sort((a, b) => a - b);
      const median = counts[Math.floor(counts.length / 2)];
      partialLast = n.get(periods[periods.length - 1])!.n < median * 0.5;
    }
  }
  const last = periods[periods.length - 1], prev = periods[periods.length - 2];
  const partialNote = partialLast ? `عدد سجلات ${periodLabel(last)} أقل من نصف المعتاد — قد تكون الفترة غير مكتملة.` : undefined;

  for (const m of ms) {
    const mName = m.display;
    const total = value(rows, m);
    const uses = [mName];

    /* ---- headline KPI ---- */
    if (t && periods.length >= 2) {
      const byP = groupValues(rows, t.name, true, m);
      const cur = byP.get(last)?.v ?? null, pr = byP.get(prev)?.v ?? null;
      const ch = cur !== null && pr !== null ? pctChange(cur, pr) : null;
      const spark = periods.slice(-12).filter((k) => byP.has(k)).map((k) => ({ period: k, value: byP.get(k)!.v }));
      const tone = ch === null ? "neutral" : toneOf(ch, m.direction);
      kpis.push({
        id: `k_${m.key ?? "count"}`, kind: "headline", tone, impact: 50 + clamp(Math.abs(ch ?? 0), 0, 40), uses: [...uses, t.display], measure: mName,
        title: `${m.agg === "avg" ? "متوسط" : m.agg === "count" ? "" : "إجمالي"} ${mName}`.trim(),
        detail: ch === null ? `${fmtVal(cur)} في ${periodLabel(last)}` : `${fmtVal(cur)} في ${periodLabel(last)} · ${ch >= 0 ? "▲" : "▼"} ${fmtPct(ch)} عن ${periodLabel(prev)}`,
        caveat: partialNote,
        facts: { total: total ?? 0, current: cur ?? 0, previous: pr ?? 0, change_pct: ch ?? 0 },
        chart: { kind: "kpi", value: total, prev: pr, changePct: ch, spark, unit: m.unit },
      });
    } else {
      kpis.push({
        id: `k_${m.key ?? "count"}`, kind: "headline", tone: "neutral", impact: 50, uses, measure: mName,
        title: `${m.agg === "avg" ? "متوسط" : m.agg === "count" ? "" : "إجمالي"} ${mName}`.trim(),
        detail: `على ${fmtVal(rows.length)} سجل`, facts: { total: total ?? 0, rows: rows.length },
        chart: { kind: "kpi", value: total, prev: null, changePct: null, spark: [], unit: m.unit },
      });
    }

    /* ---- trend ---- */
    if (t && periods.length >= 4) {
      const byP = groupValues(rows, t.name, true, m);
      const pts = periods.filter((k) => byP.has(k)).map((k) => ({ period: k, value: byP.get(k)!.v }));
      const use = partialLast ? pts.slice(0, -1) : pts;
      if (use.length >= 4) {
        const { slope, r2, fit } = linearFit(use.map((x) => x.value));
        const first = fit[0], lastFit = fit[fit.length - 1];
        const ch = pctChange(lastFit, first) ?? 0;
        const avg = use.reduce((a, b) => a + b.value, 0) / use.length;
        const max = use.reduce((a, b) => (b.value > a.value ? b : a)), min = use.reduce((a, b) => (b.value < a.value ? b : a));
        const vol = avg ? (Math.sqrt(use.reduce((a, b) => a + (b.value - avg) ** 2, 0) / use.length) / Math.abs(avg)) * 100 : 0;
        const strong = r2 >= 0.3 && Math.abs(ch) >= 5;
        const tone: Tone = strong ? toneOf(slope, m.direction) : vol > 25 ? "warn" : "neutral";
        out.push({
          id: `t_${m.key ?? "count"}`, kind: "trend", tone, uses: [...uses, t.display], measure: mName,
          impact: strong ? clamp(40 + Math.abs(ch) * r2) : vol > 25 ? 38 : 22,
          title: strong
            ? `${q(mName)} في اتجاه ${slope > 0 ? "صاعد" : "هابط"}: ${slope > 0 ? "ارتفع" : "انخفض"} نحو ${fmtPct(ch)} خلال ${use.length} أشهر`
            : vol > 25 ? `${q(mName)} متذبذب بشدة بين الأشهر (تقلّب ${fmtPct(vol)}) دون اتجاه واضح` : `${q(mName)} مستقر نسبياً خلال ${use.length} أشهر`,
          detail: `الذروة ${fmtVal(max.value)} في ${periodLabel(max.period)}، والأدنى ${fmtVal(min.value)} في ${periodLabel(min.period)}، والمتوسط ${fmtVal(avg)}.`,
          caveat: partialNote ? `استُبعد ${periodLabel(last)} من حساب الاتجاه لأنه قد يكون غير مكتمل.` : undefined,
          facts: { change_pct: ch, r2: round(r2, 2), months: use.length, max: max.value, min: min.value, avg, volatility_pct: vol },
          chart: { kind: "trend", points: use, fit, avg, max, min },
        });
      }
    }

    for (const d of ds) {
      const byD = groupValues(rows, d.name, false, m);
      const items = [...byD.entries()].map(([name, x]) => ({ name, value: x.v, n: x.n })).sort((a, b) => b.value - a.value);
      if (items.length < 2) continue;
      const dName = d.display;

      /* ---- concentration (additive measures only) ---- */
      if ((m.agg === "sum" || m.agg === "count") && items.length >= 4 && items.every((x) => x.value >= 0)) {
        const tot = items.reduce((a, b) => a + b.value, 0);
        if (tot > 0) {
          let cum = 0;
          const withCum = items.map((x) => { cum += x.value; return { name: x.name, value: x.value, cum: (cum / tot) * 100 }; });
          const k80 = withCum.findIndex((x) => x.cum >= 80 - 1e-9) + 1;
          const top1 = (items[0].value / tot) * 100;
          const ratio = k80 / items.length;
          const head = withCum.slice(0, 12);
          const rest = items.slice(12).reduce((a, b) => a + b.value, 0);
          out.push({
            id: `c_${m.key ?? "count"}_${d.name}`, kind: "concentration", tone: ratio <= 0.3 ? "warn" : "neutral", uses: [...uses, dName], measure: mName, dimension: dName,
            impact: clamp(25 + (1 - ratio) * 45 + (top1 > 40 ? 10 : 0)),
            title: ratio <= 0.5
              ? `${k80} من ${items.length} (${dName}) تشكّل 80٪ من ${q(mName)}، وتتصدرها ${q(items[0].name)} بـ${fmtPct(top1)}`
              : `${q(mName)} موزّع على ${dName} دون تركّز كبير؛ أكبرها ${q(items[0].name)} بـ${fmtPct(top1)}`,
            detail: `إجمالي ${fmtVal(tot)} موزّع على ${items.length} من ${dName}. أصغر ${items.length - k80} منها مجتمعة ${fmtPct(100 - (withCum[k80 - 1]?.cum ?? 100))}.`,
            facts: { k80, n: items.length, top1_pct: top1, total: tot, top1: items[0].value },
            chart: { kind: "pareto", items: rest > 0 ? [...head, { name: "أخرى", value: rest, cum: 100 }] : head, total: tot, k80 },
          });
        }
      }

      /* ---- movers between the last two periods ---- */
      if (t && periods.length >= 2) {
        const curRows = rows.filter((r) => keyOf(r[t.name], true) === last), prevRows = rows.filter((r) => keyOf(r[t.name], true) === prev);
        const c = groupValues(curRows, d.name, false, m), pv = groupValues(prevRows, d.name, false, m);
        const names = [...new Set([...c.keys(), ...pv.keys()])];
        if (names.length >= 2) {
          const rowsD = names.map((n) => ({ name: n, prev: pv.get(n)?.v ?? 0, cur: c.get(n)?.v ?? 0 })).map((x) => ({ ...x, delta: x.cur - x.prev, pct: pctChange(x.cur, x.prev) ?? 0 }));
          if (m.agg !== "avg") {
            const start = rowsD.reduce((a, b) => a + b.prev, 0), end = rowsD.reduce((a, b) => a + b.cur, 0);
            const totDelta = end - start;
            const sorted = [...rowsD].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
            const top = sorted[0];
            if (top && top.delta !== 0) {
              const shown = sorted.slice(0, 6), other = sorted.slice(6).reduce((a, b) => a + b.delta, 0);
              const chPct = pctChange(end, start);
              const same = Math.sign(top.delta) === Math.sign(totDelta) && totDelta !== 0;
              const share = same ? (top.delta / totDelta) * 100 : null;
              out.push({
                id: `m_${m.key ?? "count"}_${d.name}`, kind: "mover", tone: toneOf(totDelta, m.direction), uses: [...uses, dName, t.display], measure: mName, dimension: dName,
                impact: clamp(30 + Math.min(35, Math.abs(chPct ?? 0)) + (share !== null && share >= 50 ? 12 : 0)),
                title: share !== null && share >= 40 && share <= 100
                  ? `${q(top.name)} وراء ${share >= 70 ? "معظم" : "جزء كبير من"} ${totDelta > 0 ? "الارتفاع" : "الانخفاض"} في ${q(mName)}: ${signed(top.delta)} من أصل ${signed(totDelta)}`
                  : `أكبر تغيّر في ${q(mName)} جاء من ${q(top.name)} (${signed(top.delta)})، وصافي التغير ${signed(totDelta)}`,
                detail: `${periodLabel(prev)} ← ${periodLabel(last)}: من ${fmtVal(start)} إلى ${fmtVal(end)}${chPct !== null ? ` (${signedPct(chPct)})` : ""}.`,
                caveat: partialNote,
                facts: { start, end, total_delta: totDelta, change_pct: chPct ?? 0, top_delta: top.delta, top_share_pct: share ?? 0 },
                chart: {
                  kind: "waterfall", start: { label: periodLabel(prev, "short"), value: start }, end: { label: periodLabel(last, "short"), value: end },
                  steps: [...shown.map((x) => ({ name: x.name, delta: x.delta })), ...(other ? [{ name: "أخرى", delta: other }] : [])],
                },
              });
            }
          } else {
            const valid = rowsD.filter((x) => c.has(x.name) && pv.has(x.name) && x.prev !== 0);
            const sorted = [...valid].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
            const top = sorted[0];
            if (top && Math.abs(top.pct) >= 3) {
              out.push({
                id: `m_${m.key}_${d.name}`, kind: "mover", tone: toneOf(top.delta, m.direction), uses: [...uses, dName, t.display], measure: mName, dimension: dName,
                impact: clamp(25 + Math.min(40, Math.abs(top.pct))),
                title: `أكبر تحرّك في ${q(mName)} لدى ${q(top.name)}: من ${fmtVal(top.prev)} إلى ${fmtVal(top.cur)} (${signedPct(top.pct)})`,
                detail: `مقارنة ${periodLabel(last)} بـ${periodLabel(prev)} لكل ${dName}.`,
                caveat: partialNote,
                facts: { prev: top.prev, cur: top.cur, pct: top.pct },
                chart: { kind: "movers", items: sorted.slice(0, 8).map((x) => ({ name: x.name, prev: x.prev, cur: x.cur, pct: x.pct })), prevLabel: periodLabel(prev, "short"), curLabel: periodLabel(last, "short") },
              });
            }
          }
        }
      }

      /* ---- spread / best vs worst (rates, averages and targets) ---- */
      if ((m.agg === "avg" || m.target !== undefined) && items.length >= 3) {
        const avg = value(rows, m) ?? 0;
        const hi = items[0], lo = items[items.length - 1];
        const known = m.direction === "higher" || m.direction === "lower";
        const best = known ? (m.direction === "higher" ? hi : lo) : undefined, worst = known ? (m.direction === "higher" ? lo : hi) : undefined;
        const gapPct = lo.value !== 0 ? ((hi.value - lo.value) / Math.abs(lo.value)) * 100 : null;
        let title: string, tone: Tone = "neutral", impact = clamp(20 + Math.min(40, (gapPct ?? 0) / 2));
        const facts: Record<string, number> = { avg, max: hi.value, min: lo.value, gap_pct: gapPct ?? 0, n: items.length };
        if (m.target !== undefined && known) {
          const miss = items.filter((x) => (m.direction === "higher" ? x.value < m.target! : x.value > m.target!));
          facts.target = m.target; facts.below = miss.length;
          tone = miss.length === 0 ? "good" : miss.length / items.length > 0.4 ? "bad" : "warn";
          impact = clamp(45 + (miss.length / items.length) * 45);
          title = miss.length === 0
            ? `كل ${dName} (${items.length}) تحقق مستهدف ${q(mName)} البالغ ${fmtVal(m.target)}`
            : `${miss.length} من ${items.length} (${dName}) لا تحقق مستهدف ${q(mName)} (${fmtVal(m.target)})، أبعدها ${q(worst!.name)} بـ${fmtVal(worst!.value)}`;
        } else if (known && best && worst) {
          tone = gapPct !== null && gapPct > 30 ? "warn" : "neutral";
          title = `فجوة واضحة في ${q(mName)} بين ${dName}: ${q(best.name)} الأفضل بـ${fmtVal(best.value)} و${q(worst.name)} الأضعف بـ${fmtVal(worst.value)}`;
        } else {
          title = `${q(hi.name)} الأعلى في ${q(mName)} بـ${fmtVal(hi.value)} مقابل ${fmtVal(lo.value)} لـ${q(lo.name)}`;
        }
        out.push({
          id: `s_${m.key}_${d.name}`, kind: m.target !== undefined ? "target" : "spread", tone, impact, uses: [...uses, dName], measure: mName, dimension: dName,
          title, detail: `المتوسط العام ${fmtVal(avg)}${gapPct !== null ? `، والفرق بين الأعلى والأدنى ${fmtPct(gapPct)}` : ""}.`, facts,
          chart: { kind: "ranking", items: items.slice(0, 15).map(({ name, value }) => ({ name, value })), avg, target: m.target, direction: m.direction, best: best?.name, worst: worst?.name },
        });
      }
    }

    /* ---- overall target ---- */
    if (m.target !== undefined && total !== null && m.agg === "avg" && (m.direction === "higher" || m.direction === "lower")) {
      const gap = total - m.target;
      const ok = m.direction === "higher" ? gap >= 0 : gap <= 0;
      out.push({
        id: `g_${m.key}`, kind: "target", tone: ok ? "good" : "bad", impact: ok ? 45 : 80, uses, measure: mName,
        title: `${q(mName)} ${ok ? "يحقق" : "دون"} المستهدف: ${fmtVal(total)} مقابل ${fmtVal(m.target)}`,
        detail: `الفرق ${signed(gap)}${m.target ? ` (${fmtPct((gap / Math.abs(m.target)) * 100)})` : ""}.`,
        facts: { value: total, target: m.target, gap },
        chart: { kind: "ranking", items: [{ name: mName, value: total }], avg: total, target: m.target, direction: m.direction },
      });
    }
  }

  /* ---- status columns: share of the favourable state ---- */
  for (const s of statuses.slice(0, 2)) {
    const counts = groupValues(rows, s.name, false, { key: null, display: "", agg: "count", direction: "neutral", rate: false });
    const overall = [...counts.entries()].map(([name, x]) => ({ name, count: x.n, positive: name === s.positive })).sort((a, b) => b.count - a.count);
    const tot = overall.reduce((a, b) => a + b.count, 0);
    if (!tot) continue;
    const pos = s.positive;
    const posPct = pos ? ((counts.get(pos)?.n ?? 0) / tot) * 100 : null;
    let byDim: { dim: string; rows: { name: string; rate: number; n: number }[] } | undefined;
    let worst: { name: string; rate: number; n: number } | undefined;
    const d = ds[0];
    if (pos && d) {
      const groups = new Map<string, { n: number; hit: number }>();
      for (const r of rows) {
        const k = keyOf(r[d.name], false), v = keyOf(r[s.name], false);
        if (k === null || v === null) continue;
        const g = groups.get(k) ?? { n: 0, hit: 0 };
        g.n++; if (v === pos) g.hit++;
        groups.set(k, g);
      }
      const rs = [...groups.entries()].filter(([, g]) => g.n >= 3).map(([name, g]) => ({ name, rate: (g.hit / g.n) * 100, n: g.n })).sort((a, b) => a.rate - b.rate);
      if (rs.length >= 2) { byDim = { dim: d.display, rows: rs.slice(0, 15) }; worst = rs[0]; }
    }
    const top = overall[0];
    out.push({
      id: `st_${s.name}`, kind: "status", uses: [s.display, ...(byDim ? [byDim.dim] : [])], dimension: byDim?.dim,
      tone: posPct === null ? "neutral" : posPct >= 80 ? "good" : posPct >= 50 ? "warn" : "bad",
      impact: posPct === null ? 30 : clamp(40 + (100 - posPct) / 2 + (worst && posPct - worst.rate > 20 ? 10 : 0)),
      title: posPct !== null
        ? `${fmtPct(posPct)} من السجلات بحالة ${q(pos!)}${worst ? `، وأدناها ${q(worst.name)} بـ${fmtPct(worst.rate)}` : ""}`
        : `${q(top.name)} الحالة الأكثر شيوعاً في ${q(s.display)} بـ${fmtPct((top.count / tot) * 100)}`,
      detail: overall.slice(0, 4).map((x) => `${x.name}: ${fmtVal(x.count)}`).join(" · "),
      facts: { total: tot, positive_pct: posPct ?? 0, worst_rate: worst?.rate ?? 0, top_count: top.count },
      chart: { kind: "status", overall, byDim },
    });
    kpis.push({
      id: `ks_${s.name}`, kind: "headline", tone: posPct === null ? "neutral" : posPct >= 80 ? "good" : posPct >= 50 ? "warn" : "bad", impact: 45, uses: [s.display],
      title: pos ? `نسبة «${pos}»` : `توزيع ${s.display}`, detail: `${fmtVal(pos ? counts.get(pos)?.n ?? 0 : top.count)} من ${fmtVal(tot)} سجل`,
      facts: { pct: posPct ?? 0, total: tot },
      chart: { kind: "kpi", value: posPct ?? (top.count / tot) * 100, prev: null, changePct: null, spark: [], share: true },
    });
  }

  if (p.quality.score < 75) caveats.push(`جودة البيانات ${p.quality.score}/100: ${p.quality.issues.slice(0, 2).join("؛ ")}`);
  if (p.duplicates) caveats.push(`${p.duplicates} صف مكرر قد يضخّم المجاميع.`);
  if (partialNote) caveats.push(partialNote);

  return {
    name, rows: rows.length, quality: p.quality.score,
    period: t && periods.length ? { first: periods[0], last, n: periods.length } : undefined,
    kpis: kpis.sort((a, b) => b.impact - a.impact).slice(0, 4),
    insights: pickInsights(out),
    caveats,
    columns: [
      ...ms.filter((m) => m.key).map((m) => ({ name: m.display, role: "measure" as const })),
      ...ds.map((d) => ({ name: d.display, role: "dimension" as const })),
      ...statuses.slice(0, 2).map((s) => ({ name: s.display, role: "status" as const })),
      ...(t ? [{ name: t.display, role: "time" as const }] : []),
    ],
  };
}

/** Most important first, with variety: at most two of a kind and one per kind × measure. */
export function pickInsights(all: Finding[], max = 8): Finding[] {
  const byKind = new Map<string, number>(), seen = new Set<string>();
  const out: Finding[] = [];
  for (const f of [...all].sort((a, b) => b.impact - a.impact || a.id.localeCompare(b.id))) {
    const k = `${f.kind}|${f.measure ?? ""}`;
    if ((byKind.get(f.kind) ?? 0) >= 2 || seen.has(k)) continue;
    out.push(f); seen.add(k); byKind.set(f.kind, (byKind.get(f.kind) ?? 0) + 1);
    if (out.length >= max) break;
  }
  return out;
}

/* ------------------------------------------------------------------ AI guard */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩", FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function numbersIn(text: string): number[] {
  const t = text
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/(\d)[٬,](?=\d{3}\b)/g, "$1");
  return (t.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** Every number a brief is allowed to say: facts, and anything in the engine's own sentences. */
export function allowedNumbers(b: Brief): number[] {
  const s = new Set<number>();
  for (const f of [...b.kpis, ...b.insights]) {
    for (const v of Object.values(f.facts)) if (Number.isFinite(v)) s.add(Math.abs(v));
    for (const v of numbersIn(`${f.title} ${f.detail} ${f.caveat ?? ""}`)) s.add(v);
  }
  s.add(b.rows);
  if (b.period) { for (const v of numbersIn(`${b.period.first} ${b.period.last} ${periodLabel(b.period.first)} ${periodLabel(b.period.last)}`)) s.add(v); s.add(b.period.n); }
  for (const c of b.caveats) for (const v of numbersIn(c)) s.add(v);
  return [...s];
}

function near(x: number, a: number) {
  if (x === a) return true;
  if (Math.abs(x - a) <= Math.max(0.051, Math.abs(a) * 0.006)) return true;
  if (round(a) === x || round(a, 1) === x) return true;
  for (const m of [1e3, 1e6, 1e9]) if (Math.abs(x * m - a) <= Math.abs(a) * 0.05) return true; // "1.2 ألف"
  return false;
}

/** Numbers in `text` that are not in the computed findings. Small counting words (1–10) are allowed. */
export function inventedNumbers(text: string, allowed: number[]): number[] {
  return numbersIn(text).filter((x) => !(Number.isInteger(x) && x <= 10) && !allowed.some((a) => near(x, a)));
}

export type Consult = {
  headline: string;
  situation: string;
  complication: string;
  resolution: string;
  insights: Record<string, { title: string; so_what: string; action: string }>;
  priorities: { text: string; horizon: "now" | "30d" | "90d"; ids: string[] }[];
  questions: string[];
};

/**
 * Validates the AI's consulting layer against the brief. Unknown ids are dropped; any text carrying a
 * number the engine did not compute is replaced by the engine's own wording (or removed).
 */
export function sanitizeConsult(raw: unknown, b: Brief): { consult: Consult; rejected: number } {
  const allowed = allowedNumbers(b);
  let rejected = 0;
  const ok = (s: unknown, max: number): string => {
    const v = typeof s === "string" ? s.trim().slice(0, max) : "";
    if (!v) return "";
    if (inventedNumbers(v, allowed).length) { rejected++; return ""; }
    return v;
  };
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ids = new Set(b.insights.map((f) => f.id));
  const insights: Consult["insights"] = {};
  for (const it of Array.isArray(r.insights) ? r.insights : []) {
    const o = (it ?? {}) as Record<string, unknown>;
    const id = String(o.id ?? "");
    if (!ids.has(id) || insights[id]) continue;
    const f = b.insights.find((x) => x.id === id)!;
    insights[id] = { title: ok(o.title, 220) || f.title, so_what: ok(o.so_what, 320), action: ok(o.action, 240) };
  }
  const priorities = (Array.isArray(r.priorities) ? r.priorities : []).slice(0, 5).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const h = String(o.horizon);
    return { text: ok(o.text, 220), horizon: (h === "now" || h === "30d" || h === "90d" ? h : "30d") as "now" | "30d" | "90d", ids: (Array.isArray(o.ids) ? o.ids : []).map(String).filter((i) => ids.has(i)).slice(0, 4) };
  }).filter((x) => x.text);
  return {
    consult: {
      headline: ok(r.headline, 160) || b.insights[0]?.title || b.name,
      situation: ok(r.situation, 420),
      complication: ok(r.complication, 420),
      resolution: ok(r.resolution, 420),
      insights, priorities,
      questions: (Array.isArray(r.questions) ? r.questions : []).slice(0, 4).map((x) => ok(x, 200)).filter(Boolean),
    },
    rejected,
  };
}

/** What is sent to the AI: findings and their numbers only — never rows. */
export function consultPayload(b: Brief) {
  const f = (x: Finding) => ({ id: x.id, kind: x.kind, tone: x.tone, impact: Math.round(x.impact), title: x.title, detail: x.detail, caveat: x.caveat ?? "", facts: Object.fromEntries(Object.entries(x.facts).map(([k, v]) => [k, round(v, 2)])) });
  return {
    name: b.name, rows: b.rows, quality: b.quality,
    period: b.period ? `${periodLabel(b.period.first)} – ${periodLabel(b.period.last)} (${b.period.n} أشهر)` : "",
    kpis: b.kpis.map(f), insights: b.insights.map(f), caveats: b.caveats,
  };
}
