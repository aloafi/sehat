"use client";

import { useMemo, useState } from "react";
import { Redo2, RotateCcw, Sparkles, Undo2 } from "lucide-react";
import type { DatasetFull, Direction, GaugeStyle, Visual, VisualType } from "@/lib/types";
import { profileDataset } from "@/lib/cortex/profile";
import { CHARTS, compatible, switchType } from "@/lib/cortex/charts";
import { naturalAgg } from "@/lib/cortex/profile";
import { VisualChart } from "../vizview";
import { ColorStudio } from "./color-studio";
import { Alert, Sheet } from "../ui";

export const GAUGE_STYLES: [GaugeStyle, string][] = [["pointer", "مؤشر على قوس"], ["ring", "حلقة"], ["linear", "مسطرة"], ["dial", "عدّاد بإبرة"]];
const SCALE_TYPES: VisualType[] = ["gauge", "bullet", "progress", "kpi", "bar", "lollipop"];

export function ChartEditor({ ds, visual, original, onClose, onSave }: {
  ds: DatasetFull; visual: Visual; original?: Visual; onClose: () => void; onSave: (v: Visual) => void;
}) {
  const profile = useMemo(() => profileDataset(ds.rows, ds.columns), [ds]);
  const [hist, setHist] = useState<Visual[]>([visual]);
  const [at, setAt] = useState(0);
  const [tab, setTab] = useState<"data" | "colors" | "why">("data");
  const v = hist[at];
  const push = (n: Visual) => { setHist((h) => [...h.slice(0, at + 1), n]); setAt((a) => a + 1); };
  const set = (p: Partial<Visual>) => push({ ...v, ...p, rec: { ...(v.rec ?? { source: "user" }), source: "user" } });
  const check = compatible(v, profile);
  const col = (n?: string) => profile.columns.find((c) => c.name === n);
  const y = col(v.y);
  const min = v.min ?? 0;
  const max = v.max ?? (y?.stats ? (y.semantic.kind === "rate" || y.semantic.kind === "score" ? Math.max(100, Math.ceil(y.stats.max)) : Math.ceil(y.stats.max * 1.1)) : 100);
  const dir: Direction = v.direction ?? y?.direction ?? "undefined";
  const opts = (types: string[]) => profile.columns.filter((c) => types.includes(c.physical));
  const def = CHARTS.find((c) => c.type === v.type)!;

  return (
    <Sheet open onClose={onClose} title="محرر الرسم">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1">
          <button className="btn btn-outline min-h-9 px-3" onClick={() => setAt((a) => Math.max(0, a - 1))} disabled={at === 0} aria-label="تراجع"><Undo2 className="size-4" /></button>
          <button className="btn btn-outline min-h-9 px-3" onClick={() => setAt((a) => Math.min(hist.length - 1, a + 1))} disabled={at >= hist.length - 1} aria-label="إعادة"><Redo2 className="size-4" /></button>
          {original && <button className="btn btn-outline min-h-9 px-3 text-xs" onClick={() => push(original)}><RotateCcw className="size-3.5" aria-hidden /> استعادة توصية النظام</button>}
        </div>

        <div className="rounded-xl border border-outline p-2">
          {check.ok ? <VisualChart v={v} rows={ds.rows} columns={ds.columns} /> : <Alert kind="error">{check.reason}</Alert>}
        </div>

        <div className="flex rounded-full bg-surface-2 p-1 text-sm" role="tablist">
          {([["data", "البيانات والشكل"], ["colors", "الألوان والحدود"], ["why", "لماذا هذا الرسم؟"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-9 flex-1 rounded-full ${tab === k ? "bg-surface-1 font-medium shadow-sm" : "text-muted"}`}>{l}</button>
          ))}
        </div>

        {tab === "data" && (
          <>
            <label className="flex flex-col gap-1 text-sm font-medium">العنوان<input className="field" value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={80} /></label>
            <label className="flex flex-col gap-1 text-sm font-medium">عنوان فرعي (اختياري)<input className="field" value={v.subtitle ?? ""} onChange={(e) => set({ subtitle: e.target.value || undefined })} maxLength={120} /></label>
            <div>
              <p className="mb-1.5 text-sm font-medium">نوع العرض</p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {CHARTS.map((c) => {
                  const cand = switchType(v, c.type, profile);
                  const ok = compatible(cand, profile);
                  return (
                    <button key={c.type} onClick={() => ok.ok && push(cand)} disabled={!ok.ok} aria-pressed={v.type === c.type}
                      title={ok.ok ? c.family : ok.reason}
                      className={`rounded-xl border px-2 py-2 text-right text-sm ${v.type === c.type ? "border-primary bg-primary-container text-on-primary-container" : ok.ok ? "border-outline hover:border-primary" : "border-dashed border-outline text-muted opacity-60"}`}>
                      <span className="block font-medium">{c.label}</span>
                      <span className="block truncate text-[0.65rem] text-muted">{ok.ok ? c.family : ok.reason}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {v.type === "gauge" && (
              <div>
                <p className="mb-1.5 text-sm font-medium">شكل العدّاد</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {GAUGE_STYLES.map(([k, l]) => (
                    <button key={k} onClick={() => set({ gaugeStyle: k })} aria-pressed={(v.gaugeStyle ?? "dial") === k}
                      className={`rounded-xl border px-1 py-2 text-xs ${(v.gaugeStyle ?? "dial") === k ? "border-primary bg-primary-container font-medium text-on-primary-container" : "border-outline hover:border-primary"}`}>{l}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              {def.x && (
                <label className="flex flex-col gap-1 text-sm font-medium">المحور
                  <select className="field" value={v.x ?? ""} onChange={(e) => set({ x: e.target.value || undefined })}>
                    <option value="">—</option>{opts(def.x).map((c) => <option key={c.name} value={c.name}>{c.display}</option>)}
                  </select>
                </label>
              )}
              {def.needsY && (
                <label className="flex flex-col gap-1 text-sm font-medium">القيمة
                  <select className="field" value={v.y ?? ""} onChange={(e) => { const c = col(e.target.value); set({ y: e.target.value || undefined, agg: c ? naturalAgg(c) : v.agg }); }}>
                    <option value="">—</option>{opts(["number"]).map((c) => <option key={c.name} value={c.name}>{c.display}</option>)}
                  </select>
                </label>
              )}
              {def.group && (
                <label className="flex flex-col gap-1 text-sm font-medium">التقسيم {def.group === "optional" && <span className="text-xs font-normal text-muted">(اختياري)</span>}
                  <select className="field" value={v.group ?? ""} onChange={(e) => set({ group: e.target.value || undefined })}>
                    <option value="">—</option>{opts(["category", "date"]).filter((c) => c.name !== v.x).map((c) => <option key={c.name} value={c.name}>{c.display}</option>)}
                  </select>
                </label>
              )}
              {def.needsY && v.type !== "scatter" && v.type !== "histogram" && (
                <label className="flex flex-col gap-1 text-sm font-medium">التجميع
                  <select className="field" value={v.agg ?? (y ? naturalAgg(y) : "sum")} onChange={(e) => set({ agg: e.target.value as Visual["agg"] })}>
                    <option value="sum">مجموع</option><option value="avg">متوسط</option><option value="count">عدد الصفوف</option><option value="max">أعلى</option><option value="min">أدنى</option>
                  </select>
                </label>
              )}
              {["bar", "lollipop", "stacked_bar", "treemap"].includes(v.type) && (
                <>
                  <label className="flex flex-col gap-1 text-sm font-medium">الترتيب
                    <select className="field" value={v.sort ?? "none"} onChange={(e) => set({ sort: e.target.value as Visual["sort"] })}>
                      <option value="desc">من الأعلى</option><option value="asc">من الأدنى</option><option value="none">كما في البيانات</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">أعلى عدد فئات
                    <input type="number" min={3} max={40} className="field num" value={v.limit ?? ""} placeholder="الكل" onChange={(e) => set({ limit: e.target.value ? Number(e.target.value) : undefined })} />
                  </label>
                </>
              )}
            </div>
            {y && naturalAgg(y) === "avg" && v.agg === "sum" && <Alert kind="error">«{y.display}» متوسط أو نسبة؛ جمعه يعطي رقماً مضللاً. استخدمي «متوسط».</Alert>}
          </>
        )}

        {tab === "colors" && (
          <ColorStudio spec={v.colors} min={min} max={max} target={v.target ?? y?.target} direction={dir}
            onChange={(colors, sc) => set({ colors, ...(sc ?? {}) })}
            onScale={SCALE_TYPES.includes(v.type) ? (s) => set({ ...s }) : undefined} />
        )}

        {tab === "why" && (
          <div className="flex flex-col gap-2 text-sm">
            <p><b>المصدر:</b> {v.rec?.source === "ai" ? "اختيار الذكاء الاصطناعي من مرشحين حتميين" : v.rec?.source === "user" ? "تعديل يدوي" : "محرك القواعد الحتمي"}{v.rec?.score !== undefined && <> · <span className="num">{v.rec.score}</span> نقطة</>}</p>
            {(v.rec?.reasons ?? [v.why]).filter(Boolean).map((r) => <p key={r}>• {r}</p>)}
            {!!v.rec?.alternatives?.length && <p><b>بدائل صالحة:</b> {v.rec.alternatives.map((t) => CHARTS.find((c) => c.type === t)?.label).join("، ")}</p>}
            {!!v.rec?.limitations?.length && <div className="rounded-xl bg-warn-bg p-2 text-warn">{v.rec.limitations.map((l) => <p key={l}>حدود: {l}</p>)}</div>}
            <p className="flex items-center gap-1 text-xs text-muted"><Sparkles className="size-3.5" aria-hidden /> الأرقام كلها تُحسب من البيانات المخزنة؛ تغيير الشكل أو اللون لا يغيّر الحساب.</p>
          </div>
        )}

        <div className="flex gap-2">
          <button className="btn btn-outline flex-1" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary flex-1" disabled={!check.ok} onClick={() => onSave({ ...v, why: v.why || "اختيار يدوي" })}>تطبيق</button>
        </div>
      </div>
    </Sheet>
  );
}
