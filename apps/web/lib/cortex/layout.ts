/** Dashboard composition + validation of any proposed layout (AI or human) before it is applied. */
import type { Visual, Widget, WidgetSize } from "../types";
import { SIZE_FOR, type ComposedSection } from "./recommend";

export const SIZES: WidgetSize[] = ["s", "m", "l", "full"];
const rid = () => Math.random().toString(36).slice(2, 10);

export function widgetsFromSections(datasetId: string, sections: ComposedSection[], idGen: () => string = rid): Widget[] {
  const out: Widget[] = [];
  for (const s of sections) {
    out.push({ id: idGen(), kind: "section", title: s.title, size: "full" });
    for (const v of s.visuals) out.push({ id: idGen(), kind: "chart", dataset_id: datasetId, size: SIZE_FOR[v.type] ?? "m", visual: v, orig: v });
  }
  return out;
}

export type Proposal = {
  order: string[];
  sizes?: Record<string, WidgetSize>;
  sections?: { title: string; before: string }[];
  types?: Record<string, Visual["type"]>;
  changes?: string[];
  summary?: string;
};

export type Validation = { ok: boolean; errors: string[] };

/**
 * Applies a proposal to the current layout. Charts can only be re-ordered, resized or re-typed
 * (re-typing is checked separately against the data); nothing is added or removed except section titles.
 */
export function applyProposal(current: Widget[], p: Proposal, idGen: () => string = rid): { layout: Widget[]; validation: Validation } {
  const errors: string[] = [];
  const charts = current.filter((w) => w.kind === "chart");
  const ids = new Set(charts.map((w) => w.id));
  const order = (p.order ?? []).filter((id) => ids.has(id));
  const dup = order.filter((id, i) => order.indexOf(id) !== i);
  if (dup.length) errors.push(`عناصر مكررة في الترتيب: ${dup.join(", ")}`);
  const unknown = (p.order ?? []).filter((id) => !ids.has(id) && !current.some((w) => w.id === id && w.kind === "section"));
  if (unknown.length) errors.push(`معرّفات غير موجودة: ${unknown.slice(0, 5).join(", ")}`);
  const missing = charts.filter((w) => !order.includes(w.id));
  if (missing.length) errors.push(`الاقتراح أسقط ${missing.length} رسماً — لا يُسمح بحذف رسوم`);
  for (const [id, s] of Object.entries(p.sizes ?? {})) if (!SIZES.includes(s)) errors.push(`حجم غير صالح للعنصر ${id}`);

  const byId = new Map(charts.map((w) => [w.id, w]));
  const sectionsBefore = new Map((p.sections ?? []).filter((s) => s.title?.trim() && ids.has(s.before)).map((s) => [s.before, s.title.trim().slice(0, 60)]));
  const layout: Widget[] = [];
  for (const id of [...new Set(order)]) {
    const t = sectionsBefore.get(id);
    if (t) layout.push({ id: idGen(), kind: "section", title: t, size: "full" });
    const w = byId.get(id)!;
    const size = p.sizes?.[id] && SIZES.includes(p.sizes[id]) ? p.sizes[id] : w.kind === "chart" ? w.size : "full";
    const type = p.types?.[id];
    layout.push(w.kind === "chart" ? { ...w, size: size as WidgetSize, visual: type ? { ...w.visual, type, rec: { ...(w.visual.rec ?? { source: "ai" }), source: "ai" } } : w.visual } : w);
  }
  for (const w of missing) layout.push(w); // never lose a chart, even if the proposal is rejected
  return { layout, validation: { ok: errors.length === 0, errors } };
}

const FAMILY_ORDER: Record<string, number> = {
  kpi: 0, gauge: 1, progress: 2, bullet: 2, line: 3, area: 3, bar: 4, lollipop: 4, stacked_bar: 5, donut: 5, treemap: 5,
  heatmap: 6, histogram: 7, box: 7, scatter: 8, table: 9,
};
const SECTION_OF: Record<number, string> = { 0: "المؤشرات الرئيسية", 1: "المؤشرات الرئيسية", 2: "المؤشرات الرئيسية", 3: "الاتجاهات", 4: "المقارنات", 5: "التركيب", 6: "المقارنات", 7: "التوزيع والعلاقات", 8: "التوزيع والعلاقات", 9: "التفاصيل" };

/** Rule-based arrangement used when the AI is unavailable (and as a sanity baseline). Stable sort keeps the user's order within a family. */
export function deterministicProposal(current: Widget[]): Proposal {
  const charts = current.filter((w): w is Extract<Widget, { kind: "chart" }> => w.kind === "chart");
  const sorted = charts.map((w, i) => ({ w, i, f: FAMILY_ORDER[w.visual.type] ?? 5 })).sort((a, b) => a.f - b.f || a.i - b.i);
  const sizes: Record<string, WidgetSize> = {};
  const sections: { title: string; before: string }[] = [];
  const changes: string[] = [];
  let last = "";
  for (const { w, f } of sorted) {
    const want = SIZE_FOR[w.visual.type] ?? w.size;
    if (want !== w.size) { sizes[w.id] = want; changes.push(`«${w.visual.title}»: الحجم ${w.size} ← ${want}`); }
    const sec = SECTION_OF[f];
    if (sec !== last) { sections.push({ title: sec, before: w.id }); last = sec; }
  }
  const moved = sorted.filter((x, k) => charts[k]?.id !== x.w.id).length;
  if (moved) changes.unshift(`إعادة ترتيب ${moved} عنصراً: المؤشرات أولاً ثم الاتجاهات ثم المقارنات ثم التفاصيل`);
  return { order: sorted.map((x) => x.w.id), sizes, sections, changes, summary: "ترتيب حسب التسلسل التنفيذي المعتمد في المحرك" };
}
