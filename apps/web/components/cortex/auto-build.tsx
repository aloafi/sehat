"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleDashed, CircleMinus, CircleX, LoaderCircle, Wand2 } from "lucide-react";
import { AiError, api } from "@/lib/api";
import type { DatasetFull, VisualType } from "@/lib/types";
import { profileDataset } from "@/lib/cortex/profile";
import { aiBrief, analyze, compose, fromAi, type ComposedSection } from "@/lib/cortex/recommend";
import { DecisionNetwork } from "./network";
import { compatible } from "@/lib/cortex/charts";
import { widgetsFromSections } from "@/lib/cortex/layout";

type Status = "wait" | "run" | "ok" | "skip" | "fail";
type Stage = { key: string; label: string; status: Status; note?: string };

import { chartDef } from "@/lib/cortex/charts";
const STAGES: [string, string][] = [
  ["read", "قراءة البيانات"],
  ["understand", "فهم الأعمدة"],
  ["quality", "التحقق من الجودة"],
  ["questions", "اكتشاف الأسئلة التحليلية"],
  ["rank", "تقييم الرسوم وترتيبها"],
  ["ai", "مراجعة الذكاء الاصطناعي"],
  ["compose", "تكوين اللوحة"],
  ["validate", "التحقق النهائي"],
  ["save", "حفظ اللوحة كمسودة"],
];

export function AutoBuild({ ds, onClose }: { ds: DatasetFull; onClose?: () => void }) {
  const [stages, setStages] = useState<Stage[]>(STAGES.map(([key, label]) => ({ key, label, status: "wait" })));
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mix, setMix] = useState<VisualType[]>([]);

  const set = (key: string, status: Status, note?: string) => setStages((s) => s.map((x) => (x.key === key ? { ...x, status, note } : x)));
  const tick = () => new Promise((r) => setTimeout(r, 0));

  async function run() {
    setRunning(true);
    setError(null);
    setDone(null);
    setStages(STAGES.map(([key, label]) => ({ key, label, status: "wait" })));
    let stage = "read";
    try {
      set("read", "run"); await tick();
      set("read", "ok", `${ds.rows.length} صف · ${ds.columns.length} عمود`);

      stage = "understand"; set(stage, "run"); await tick();
      const profile = profileDataset(ds.rows, ds.columns);
      const statusCols = profile.columns.filter((c) => c.semantic.kind === "status").length;
      set(stage, "ok", `${profile.measures.length} رقمي · ${profile.dimensions.length} نصي/تصنيفي${statusCols ? ` (منها ${statusCols} حالة)` : ""} · ${profile.times.length} زمن`);

      stage = "quality"; set(stage, "run"); await tick();
      set(stage, profile.quality.score >= 50 ? "ok" : "fail", `الجودة ${profile.quality.score}/100${profile.quality.issues.length ? ` · ${profile.quality.issues.length} ملاحظة` : ""}`);
      if (!profile.measures.length && !profile.dimensions.length) {
        const empty = ds.columns.filter((c) => c.type === "empty").map((c) => c.name);
        throw new Error(empty.length
          ? `لا توجد أرقام لبناء رسوم: الأعمدة ${empty.join("، ")} فارغة في هذا الملف. ارفعي الملف بعد تعبئة القيم، أو الورقة التي فيها الأرقام.`
          : "لا يوجد عمود رقمي ولا تصنيفي صالح للتحليل. صحّحي أدوار الأعمدة في مستكشف البيانات.");
      }

      stage = "questions"; set(stage, "run"); await tick();
      const qs = analyze(profile);
      set(stage, "ok", `${qs.length} سؤال تحليلي`);

      stage = "rank"; set(stage, "run"); await tick();
      const cands = qs.reduce((a, q) => a + q.candidates.length, 0);
      const rej = qs.reduce((a, q) => a + q.rejected.length, 0);
      set(stage, "ok", `${cands} رسم مرشح · ${rej} مرفوض لعدم الملاءمة`);

      stage = "ai"; set(stage, "run");
      let sections: ComposedSection[] = compose(qs);
      let title = `لوحة ${ds.name}`;
      try {
        const cols = profile.columns.map((c) => ({ name: c.name, role: c.role, kind: c.semantic.kind, type: c.physical, distinct: c.distinct, direction: c.direction }));
        const r = await api.cortexCompose(ds.id, aiBrief(qs), cols);
        const res = fromAi(qs, r.sections ?? []);
        if (res.sections.flatMap((s) => s.visuals).length >= 3) {
          sections = res.sections;
          if (r.headline) title = r.headline.slice(0, 120);
          set(stage, "ok", `${r.headline ? `«${r.headline}» · ` : ""}قبلتُ ${res.accepted} اختياراً${res.corrected ? ` وصحّحت ${res.corrected}` : ""}`);
        } else set(stage, "skip", "لم يُعد اقتراحاً صالحاً؛ استُخدم الترتيب الحتمي");
      } catch (e) {
        set(stage, "skip", (e as AiError).code === "ai_not_configured" ? "غير مفعّل — استُخدم محرك القواعد" : "تعذّر — استُخدم محرك القواعد");
      }
      setMix(sections.flatMap((s) => s.visuals.map((v) => v.type)));

      stage = "compose"; set(stage, "run"); await tick();
      const layout = widgetsFromSections(ds.id, sections);
      set(stage, "ok", `${sections.length} أقسام · ${layout.filter((w) => w.kind === "chart").length} عنصر`);

      stage = "validate"; set(stage, "run"); await tick();
      const bad = layout.filter((w) => w.kind === "chart" && !compatible(w.visual, profile).ok);
      const final = layout.filter((w) => !bad.includes(w));
      set(stage, bad.length ? "fail" : "ok", bad.length ? `استُبعد ${bad.length} عنصر غير صالح` : "كل الرسوم متوافقة مع البيانات");

      stage = "save"; set(stage, "run");
      const id = await api.createDashboard(title);
      await api.saveDashboard(id, title, `بُنيت تلقائياً من «${ds.name}»`, final, 1);
      set(stage, "ok", "مسودة جاهزة للمراجعة");
      setDone(id);
    } catch (e) {
      set(stage, "fail");
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const icon = (s: Status) =>
    s === "run" ? <LoaderCircle className="size-4 animate-spin text-primary" /> :
    s === "ok" ? <CircleCheck className="size-4 text-good" /> :
    s === "skip" ? <CircleMinus className="size-4 text-muted" /> :
    s === "fail" ? <CircleX className="size-4 text-bad" /> : <CircleDashed className="size-4 text-outline-strong" />;

  return (
    <div className="flex flex-col gap-4">
      <DecisionNetwork stages={stages} />
      {mix.length > 0 && (
        <p className="text-xs text-muted">أنواع العرض المختارة: {[...new Set(mix)].map((t) => `${chartDef(t)?.label ?? t} ×${mix.filter((x) => x === t).length}`).join(" · ")}</p>
      )}
      <ol className="flex flex-col gap-1.5">
        {stages.map((s) => (
          <li key={s.key} className="flex items-start gap-2.5 rounded-xl px-2 py-1.5">
            <span className="mt-0.5">{icon(s.status)}</span>
            <span className="min-w-0 flex-1">
              <span className={`block text-sm ${s.status === "wait" ? "text-muted" : ""}`}>{s.label}</span>
              {s.note && <span className="block text-xs text-muted">{s.note}</span>}
            </span>
          </li>
        ))}
      </ol>
      {error && <p className="text-sm text-bad">{error}</p>}
      {done ? (
        <div className="flex gap-2">
          <Link href={`/studio/edit?id=${done}`} className="btn btn-primary flex-1">فتح اللوحة للمراجعة</Link>
          {onClose && <button className="btn btn-outline" onClick={onClose}>إغلاق</button>}
        </div>
      ) : (
        <button className="btn btn-primary" onClick={run} disabled={running}><Wand2 className="size-4" aria-hidden /> {running ? "يعمل…" : "ابدأ التحليل والبناء"}</button>
      )}
    </div>
  );
}
