/**
 * Analytical question generation + chart candidate ranking. Deterministic and explainable:
 * every score is a sum of named factors, never a made-up probability.
 */
import type { Visual, VisualType, WidgetSize } from "../types";
import { CHARTS, compatible, type Task } from "./charts";
import { naturalAgg, type ColumnProfile, type DatasetProfile } from "./profile";
import { defaultZones } from "./color";

export type Factor = { name: string; points: number };
export type Candidate = { id: string; visual: Visual; score: number; factors: Factor[]; reasons: string[]; limitations: string[] };
export type Rejected = { type: VisualType; reason: string };
export type Question = { id: string; text: string; task: Task; importance: number; candidates: Candidate[]; rejected: Rejected[] };

const AGG_AR = { sum: "إجمالي", avg: "متوسط" };

/** Base fit of a chart type for a task (higher = better established practice). */
const FIT: Partial<Record<Task, Partial<Record<VisualType, number>>>> = {
  headline: { kpi: 60, gauge: 45 },
  target: { bullet: 60, gauge: 52, progress: 48 },
  trend: { line: 60, area: 46, bar: 42 },
  comparison: { bar: 60, lollipop: 50 },
  composition: { stacked_bar: 52, treemap: 46, donut: 44 },
  matrix: { heatmap: 58 },
  distribution: { histogram: 56, box: 54 },
  relationship: { scatter: 56 },
  detail: { table: 30 },
};
const IMPORTANCE: Record<Task, number> = { headline: 95, target: 92, trend: 85, comparison: 75, composition: 60, matrix: 55, distribution: 45, relationship: 40, detail: 10 };

function measures(p: DatasetProfile) {
  return p.columns
    .filter((c) => c.physical === "number" && (c.role === "measure" || c.role === "target") && c.role !== "target")
    .sort((a, b) => b.quality.score - a.quality.score)
    .slice(0, 6);
}
function dims(p: DatasetProfile) {
  return p.columns.filter((c) => c.physical === "category" && c.role === "dimension" && c.distinct >= 2 && c.distinct <= 60).sort((a, b) => a.distinct - b.distinct);
}
function scaleOf(m: ColumnProfile) {
  if (m.semantic.kind === "rate" || m.semantic.kind === "score") return { min: 0, max: m.stats && m.stats.max > 100 ? Math.ceil(m.stats.max) : 100 };
  return undefined;
}

export function analyze(p: DatasetProfile): Question[] {
  const qs: Question[] = [];
  const ms = measures(p);
  const ds = dims(p);
  const t = p.columns.find((c) => c.physical === "date" && c.role === "time");
  const small = ds.find((d) => d.distinct <= 5);

  for (const m of ms) {
    const agg = naturalAgg(m);
    const label = `${AGG_AR[agg]} ${m.display}`;
    const target = m.target ?? targetFromColumn(p, m);
    const sc = scaleOf(m);

    const head: Visual[] = [{ type: "kpi", title: label, y: m.name, agg, direction: m.direction, why: "" }];
    if (sc) head.push({ type: "gauge", gaugeStyle: "pointer", title: label, y: m.name, agg, min: sc.min, max: sc.max, target, direction: m.direction, colors: zonesFor(m, sc.min, sc.max, target), why: "" });
    qs.push(question(`q_head_${m.name}`, `ما ${label}؟`, target !== undefined && sc ? "target" : "headline", head, p, m));
    if (target !== undefined && sc) {
      qs.push(question(`q_target_${m.name}`, `هل ${m.display} على المستهدف؟`, "target", [
        { type: "bullet", title: `${m.display} مقابل المستهدف`, y: m.name, agg, min: sc.min, max: sc.max, target, direction: m.direction, colors: zonesFor(m, sc.min, sc.max, target), why: "" },
        { type: "progress", title: `${m.display} مقابل المستهدف`, y: m.name, agg, min: sc.min, max: sc.max, target, direction: m.direction, colors: zonesFor(m, sc.min, sc.max, target), why: "" },
      ], p, m));
    }
    if (t) {
      qs.push(question(`q_trend_${m.name}`, `كيف تغيّر ${m.display} عبر الزمن؟`, "trend", [
        { type: "line", title: `${m.display} عبر الزمن${small ? ` حسب ${small.display}` : ""}`, x: t.name, y: m.name, group: small?.name, agg, why: "" },
        { type: "line", title: `${m.display} عبر الزمن`, x: t.name, y: m.name, agg, why: "" },
        { type: "area", title: `${m.display} عبر الزمن`, x: t.name, y: m.name, agg, why: "" },
        { type: "bar", title: `${m.display} حسب الفترة`, x: t.name, y: m.name, agg, why: "" },
      ], p, m));
    }
    for (const d of ds.slice(0, 2)) {
      qs.push(question(`q_cmp_${m.name}_${d.name}`, `كيف يختلف ${m.display} بين ${d.display}؟`, "comparison", [
        { type: "bar", title: `${m.display} حسب ${d.display}`, x: d.name, y: m.name, agg, sort: "desc", limit: d.distinct > 15 ? 15 : undefined, ...(sc ? { min: sc.min, max: sc.max, target, direction: m.direction, colors: zonesFor(m, sc.min, sc.max, target) } : {}), why: "" },
        { type: "lollipop", title: `${m.display} حسب ${d.display}`, x: d.name, y: m.name, agg, sort: "desc", limit: d.distinct > 15 ? 15 : undefined, ...(sc ? { min: sc.min, max: sc.max, target, direction: m.direction, colors: zonesFor(m, sc.min, sc.max, target) } : {}), why: "" },
      ], p, m));
      if (agg === "sum") {
        qs.push(question(`q_comp_${m.name}_${d.name}`, `ما حصة كل ${d.display} من ${m.display}؟`, "composition", [
          { type: "donut", title: `توزيع ${m.display} حسب ${d.display}`, x: d.name, y: m.name, agg, sort: "desc", why: "" },
          { type: "treemap", title: `توزيع ${m.display} حسب ${d.display}`, x: d.name, y: m.name, agg, why: "" },
          ...(t ? [{ type: "stacked_bar" as const, title: `${m.display} حسب الفترة و${d.display}`, x: t.name, group: d.name, y: m.name, agg, why: "" }] : []),
        ], p, m));
      }
    }
    const pair = ds.length >= 2 ? [ds[1], ds[0]] : t && ds[0] ? [ds[0], t] : null;
    if (pair) {
      qs.push(question(`q_mx_${m.name}`, `أين يتركز ${m.display} بين ${pair[0].display} و${pair[1].display}؟`, "matrix", [
        { type: "heatmap", title: `${m.display}: ${pair[0].display} × ${pair[1].display}`, x: pair[0].name, group: pair[1].name, y: m.name, agg, why: "" },
      ], p, m));
    }
    qs.push(question(`q_dist_${m.name}`, `كيف تتوزع قيم ${m.display}؟`, "distribution", [
      { type: "histogram", title: `توزيع قيم ${m.display}`, y: m.name, agg, why: "" },
      ...(ds[0] ? [{ type: "box" as const, title: `تشتت ${m.display} حسب ${ds[0].display}`, x: ds[0].name, y: m.name, agg, why: "" }] : []),
    ], p, m));
  }
  for (let i = 0; i < Math.min(ms.length, 3); i++) for (let j = i + 1; j < Math.min(ms.length, 3); j++) {
    qs.push(question(`q_rel_${ms[i].name}_${ms[j].name}`, `هل يرتبط ${ms[j].display} بـ${ms[i].display}؟`, "relationship", [
      { type: "scatter", title: `${ms[j].display} مقابل ${ms[i].display}`, x: ms[i].name, y: ms[j].name, why: "" },
    ], p, ms[j]));
  }
  // ---- text / status columns: the engine counts records; nothing is estimated ----
  const cats = p.columns
    .filter((c) => c.physical === "category" && c.role === "dimension" && c.distinct >= 2 && c.distinct <= 40 && c.distinct < Math.max(3, p.rows * 0.8))
    .sort((a, b) => Number(b.semantic.kind === "status") - Number(a.semantic.kind === "status") || a.distinct - b.distinct);
  if (cats.length || !ms.length) qs.push(question("q_count", "كم عدد السجلات؟", "headline", [{ type: "kpi", title: "عدد السجلات", agg: "count", why: "" }], p));
  for (const d of cats.slice(0, 4)) {
    if (d.semantic.kind === "status") {
      const val = d.positive ?? d.top?.[0]?.value;
      if (val) qs.push(question(`q_share_${d.name}`, `ما نسبة «${val}» في ${d.display}؟`, "headline", [{ type: "kpi", title: `نسبة «${val}» (${d.display})`, agg: "count", share: { column: d.name, value: val }, why: "" }], p));
    }
    qs.push(question(`q_cnt_${d.name}`, `كيف تتوزع السجلات حسب ${d.display}؟`, "composition", [
      { type: "donut", title: `توزيع السجلات حسب ${d.display}`, x: d.name, agg: "count", sort: "desc", why: "" },
      { type: "bar", title: `عدد السجلات حسب ${d.display}`, x: d.name, agg: "count", sort: "desc", limit: d.distinct > 15 ? 15 : undefined, why: "" },
      { type: "treemap", title: `توزيع السجلات حسب ${d.display}`, x: d.name, agg: "count", why: "" },
      { type: "lollipop", title: `عدد السجلات حسب ${d.display}`, x: d.name, agg: "count", sort: "desc", limit: d.distinct > 15 ? 15 : undefined, why: "" },
    ], p));
    if (t) {
      qs.push(question(`q_cnt_trend_${d.name}`, `كيف تغيّر ${d.display} عبر الزمن؟`, "trend", [
        ...(d.distinct <= 6 ? [
          { type: "stacked_bar" as const, title: `${d.display} حسب الفترة`, x: t.name, group: d.name, agg: "count" as const, why: "" },
          { type: "line" as const, title: `${d.display} عبر الزمن`, x: t.name, group: d.name, agg: "count" as const, why: "" },
        ] : []),
        { type: "line", title: "عدد السجلات عبر الزمن", x: t.name, agg: "count", why: "" },
      ], p));
    }
  }
  if (cats.length >= 2) {
    const st = cats.find((c) => c.semantic.kind === "status" && c.distinct <= 12) ?? cats[0];
    const other = cats.find((c) => c !== st)!;
    qs.push(question(`q_cnt_mx_${other.name}_${st.name}`, `كيف يتوزع ${st.display} بين ${other.display}؟`, "matrix", [
      { type: "stacked_bar", title: `${st.display} حسب ${other.display}`, x: other.name, group: st.name, agg: "count", why: "" },
      { type: "heatmap", title: `${other.display} × ${st.display} (عدد السجلات)`, x: other.name, group: st.name, agg: "count", why: "" },
    ], p));
  }
  qs.push(question("q_detail", "ما التفاصيل الكاملة؟", "detail", [{ type: "table", title: "البيانات التفصيلية", why: "" }], p));
  return qs.filter((q) => q.candidates.length).sort((a, b) => b.importance - a.importance);
}

function targetFromColumn(p: DatasetProfile, m: ColumnProfile): number | undefined {
  const t = p.columns.find((c) => c.role === "target" && c.physical === "number" && c.stats && c.stats.std === 0);
  return t?.stats ? t.stats.mean : m.target;
}
function zonesFor(m: ColumnProfile, min: number, max: number, target?: number) {
  const zones = defaultZones(m.direction, min, max, target);
  return zones.length ? { mode: "zones" as const, zones } : { mode: "auto" as const };
}

function question(id: string, text: string, task: Task, specs: Visual[], p: DatasetProfile, m?: ColumnProfile): Question {
  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  const rejected: Rejected[] = [];
  for (const v of specs) {
    const key = JSON.stringify([v.type, v.x, v.y, v.group]);
    if (seen.has(key)) continue;
    seen.add(key);
    const c = compatible(v, p);
    if (!c.ok) { rejected.push({ type: v.type, reason: c.reason }); continue; }
    candidates.push(score(id, v, task, p, m));
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates) {
    c.visual.why = c.reasons[0] ?? "";
    c.visual.rec = { source: "engine", score: c.score, reasons: c.reasons, alternatives: candidates.filter((o) => o !== c).map((o) => o.visual.type), limitations: c.limitations };
  }
  const quality = m ? m.quality.score : 100;
  return { id, text, task, importance: Math.round(IMPORTANCE[task] * (0.6 + 0.4 * quality / 100)), candidates, rejected };
}

function score(qid: string, v: Visual, task: Task, p: DatasetProfile, m?: ColumnProfile): Candidate {
  const f: Factor[] = [];
  const reasons: string[] = [];
  const lim: string[] = [];
  const x = p.columns.find((c) => c.name === v.x);
  const g = p.columns.find((c) => c.name === v.group);
  f.push({ name: "ملاءمة الشكل للسؤال", points: FIT[task]?.[v.type] ?? 20 });
  const card = x ? (x.physical === "date" ? x.temporal?.periods ?? x.distinct : x.distinct) : 0;
  switch (v.type) {
    case "kpi":
      reasons.push(v.share ? `نسبة السجلات التي قيمتها «${v.share.value}» — تُحسب بعدّ الصفوف` : v.agg === "count" && !v.y ? "عدد الصفوف في الجدول" : `رقم واحد واضح لـ${v.title}؛ أسرع قراءة للتنفيذي`);
      if (m && naturalAgg(m) === "avg") lim.push("المتوسط يخفي التفاوت بين الوحدات");
      break;
    case "gauge":
      reasons.push(`القيمة على مقياس معروف (${v.min}–${v.max})${v.target !== undefined ? ` مع المستهدف ${v.target}` : ""}`);
      if (v.direction === "undefined" || !v.direction) { f.push({ name: "اتجاه المؤشر غير محدد", points: -15 }); lim.push("حدّدي هل الأعلى أفضل أم الأقل لتلوين المناطق"); }
      lim.push("العدّاد يأخذ مساحة أكبر من بطاقة الرقم لنفس المعلومة");
      break;
    case "bullet": reasons.push("يقارن الفعلي بالمستهدف ومناطق الأداء في سطر واحد مقروء"); break;
    case "progress": reasons.push("شريط بسيط يبيّن نسبة الإنجاز من المستهدف"); break;
    case "line":
      reasons.push(`${card} فترة متتالية؛ الخط يُظهر الاتجاه والتغيرات بوضوح`);
      if (card >= 6) f.push({ name: "سلسلة زمنية كافية", points: 8 });
      if (g) { reasons.push(`مقسّم حسب ${g.display} (${g.distinct} فئات) للمقارنة عبر الزمن`); f.push({ name: "تقسيم مقروء", points: g.distinct <= 5 ? 6 : -6 }); }
      break;
    case "area": reasons.push("يُظهر الحجم المتراكم عبر الزمن"); lim.push("أقل دقة من الخط في قراءة القيم"); break;
    case "bar":
      if (x?.physical === "date") { reasons.push("أعمدة للفترات عندما تكون قليلة"); if (card > 12) f.push({ name: "فترات كثيرة للأعمدة", points: -12 }); }
      else { reasons.push(`${card} فئة؛ الأعمدة المرتبة أوضح طريقة للمقارنة`); if (card > 15) { f.push({ name: "فئات كثيرة — أعلى 15 فقط", points: -6 }); lim.push(`يعرض أعلى 15 من ${card}`); } }
      break;
    case "lollipop": reasons.push("بديل أخف للأعمدة مع فئات كثيرة"); if (card > 10) f.push({ name: "فئات كثيرة", points: 8 }); break;
    case "donut": reasons.push(`${card} فئات فقط؛ الحصص من الكل مقروءة`); lim.push("المقارنة الدقيقة بين الحصص أصعب من الأعمدة"); break;
    case "treemap": reasons.push(`حصص ${card} فئة في مساحة واحدة`); if (card <= 5) f.push({ name: "فئات قليلة — الحلقة أوضح", points: -8 }); break;
    case "stacked_bar": reasons.push("يُظهر الإجمالي وتركيبه لكل فترة"); lim.push("صعوبة مقارنة الأجزاء غير السفلية"); break;
    case "heatmap": reasons.push("يكشف تركز القيم عند تقاطع تصنيفين"); break;
    case "histogram": reasons.push(`توزيع ${p.rows} قيمة على فئات متساوية`); break;
    case "box": reasons.push("يقارن الوسيط والتشتت والقيم المتطرفة بين الفئات"); lim.push("يحتاج قارئاً معتاداً على هذا الشكل"); f.push({ name: "أقل شيوعاً لدى التنفيذيين", points: -6 }); break;
    case "scatter": reasons.push("يكشف العلاقة بين رقمين؛ الارتباط لا يعني السببية"); break;
    case "table": reasons.push("التفاصيل الكاملة للرجوع إليها"); break;
  }
  if (p.rows < 5) f.push({ name: "صفوف قليلة جداً", points: -15 });
  if (m && m.quality.score < 70) { f.push({ name: "جودة بيانات منخفضة", points: -10 }); lim.push(`جودة عمود «${m.display}» ${m.quality.score}/100`); }
  const total = f.reduce((a, b) => a + b.points, 0);
  return { id: `${qid}:${v.type}:${v.group ?? ""}`, visual: { ...v }, score: total, factors: f, reasons, limitations: lim };
}

export const SIZE_FOR: Record<VisualType, WidgetSize> = {
  kpi: "s", gauge: "s", progress: "m", bullet: "m", line: "l", area: "l", bar: "m", lollipop: "m", stacked_bar: "l",
  donut: "m", treemap: "m", heatmap: "full", scatter: "m", histogram: "m", box: "m", table: "full",
};

export type ComposedSection = { title: string; visuals: Visual[] };

/** Same chart type again costs points, so a dashboard does not collapse into bar after bar.
 *  An alternative wins only if it is still a sound fit (within the margin of the best). */
const REPEAT_PENALTY = 14;
const FREE_REPEATS: Partial<Record<VisualType, number>> = { kpi: 4, gauge: 1 };
export function pickDiverse(q: Question, used: Map<VisualType, number>): Candidate | undefined {
  const best = q.candidates[0];
  if (!best) return undefined;
  let pick = best, pickScore = -Infinity;
  for (const c of q.candidates) {
    if (best.score - c.score > 18) continue;
    const n = used.get(c.visual.type) ?? 0;
    const adj = c.score - REPEAT_PENALTY * Math.max(0, n - (FREE_REPEATS[c.visual.type] ?? 0));
    if (adj > pickScore) { pick = c; pickScore = adj; }
  }
  return pick;
}

const SECTION_GROUPS: [string, Task[]][] = [
  ["المؤشرات الرئيسية", ["headline", "target"]],
  ["الاتجاهات", ["trend"]],
  ["المقارنات", ["comparison", "composition", "matrix"]],
  ["التوزيع والعلاقات", ["distribution", "relationship"]],
  ["التفاصيل", ["detail"]],
];

/** Executive hierarchy: headline KPIs → targets → trends → comparisons → composition/matrix → distribution → detail. */
export function compose(qs: Question[], max = 10): ComposedSection[] {
  const caps: Record<Task, number> = { headline: 4, target: 2, trend: 2, comparison: 2, composition: 2, matrix: 1, distribution: 1, relationship: 1, detail: 1 };
  const used: Partial<Record<Task, number>> = {};
  const types = new Map<VisualType, number>();
  const chosen: { task: Task; v: Visual }[] = [];
  const seenY = new Map<string, number>();
  for (const q of qs) {
    if (chosen.length >= max) break;
    if ((used[q.task] ?? 0) >= caps[q.task]) continue;
    const pick = pickDiverse(q, types);
    if (!pick) continue;
    const yk = `${q.task}|${pick.visual.y ?? `#${pick.visual.x ?? ""}${pick.visual.group ?? ""}${pick.visual.share?.column ?? ""}`}`;
    if (q.task !== "headline" && (seenY.get(yk) ?? 0) >= 1) continue;
    used[q.task] = (used[q.task] ?? 0) + 1;
    seenY.set(yk, (seenY.get(yk) ?? 0) + 1);
    types.set(pick.visual.type, (types.get(pick.visual.type) ?? 0) + 1);
    chosen.push({ task: q.task, v: pick.visual });
  }
  return SECTION_GROUPS
    .map(([title, tasks]) => ({ title, visuals: chosen.filter((c) => tasks.includes(c.task)).map((c) => c.v) }))
    .filter((s) => s.visuals.length);
}

/** What the AI sees: questions with their compatible chart options and scores. No rows, no raw values. */
export function aiBrief(qs: Question[], limit = 20) {
  return qs.filter((q) => q.candidates.length).slice(0, limit).map((q) => ({
    id: q.id, task: q.task, question: q.text, importance: q.importance,
    options: q.candidates.slice(0, 4).map((c) => ({ type: c.visual.type, title: c.visual.title, score: c.score, why: c.reasons[0] ?? "" })),
  }));
}

export type AiSection = { title: string; items: { q: string; type: string }[] };
/** Accepts the AI's choice only where it names a known question and one of that question's compatible options. */
export function fromAi(qs: Question[], sections: AiSection[]): { sections: ComposedSection[]; accepted: number; corrected: number } {
  const byId = new Map(qs.map((q) => [q.id, q]));
  let accepted = 0, corrected = 0;
  const seen = new Set<string>();
  const out = sections.map((s) => ({
    title: String(s.title ?? "").slice(0, 60) || "قسم",
    visuals: (s.items ?? []).flatMap((it) => {
      const q = byId.get(String(it.q));
      if (!q || !q.candidates.length || seen.has(q.id)) return [];
      seen.add(q.id);
      const c = q.candidates.find((x) => x.visual.type === it.type);
      if (c) accepted++; else corrected++;
      const v = (c ?? q.candidates[0]).visual;
      return [{ ...v, rec: { ...v.rec!, source: "ai" as const } }];
    }),
  })).filter((s) => s.visuals.length);
  return { sections: out, accepted, corrected };
}

export const ALL_TYPES = CHARTS.map((c) => c.type);
