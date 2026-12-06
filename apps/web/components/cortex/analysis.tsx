"use client";

import { useMemo, useState } from "react";
import { ChevronDown, CircleAlert, CircleCheck } from "lucide-react";
import type { DatasetProfile } from "@/lib/cortex/profile";
import { analyze } from "@/lib/cortex/recommend";
import { chartDef } from "@/lib/cortex/charts";

export function AnalysisPanel({ profile }: { profile: DatasetProfile }) {
  const qs = useMemo(() => analyze(profile), [profile]);
  const [open, setOpen] = useState<string | null>(qs[0]?.id ?? null);
  const name = (n: string) => profile.columns.find((c) => c.name === n)?.display ?? n;
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="flex flex-col gap-4">
        <div className="card p-4">
          <p className="text-sm text-muted">جودة البيانات</p>
          <p className="num mt-1 text-3xl font-medium">{profile.quality.score}<span className="text-base text-muted">/100</span></p>
          <div className="mt-2 h-2 rounded-full bg-surface-2"><div className={`h-2 rounded-full ${profile.quality.score >= 80 ? "bg-good" : profile.quality.score >= 60 ? "bg-warn" : "bg-bad"}`} style={{ width: `${profile.quality.score}%` }} /></div>
          {profile.quality.issues.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              {profile.quality.issues.slice(0, 8).map((i) => <li key={i} className="flex gap-1.5"><CircleAlert className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden />{i}</li>)}
            </ul>
          ) : <p className="mt-3 flex items-center gap-1.5 text-sm text-good"><CircleCheck className="size-4" aria-hidden /> لا توجد ملاحظات جودة</p>}
        </div>
        <div className="card p-4 text-sm">
          <p className="mb-2 font-medium">بنية الجدول</p>
          <Line k="المقاييس" v={profile.measures.map(name)} />
          <Line k="الأبعاد" v={profile.dimensions.map(name)} />
          <Line k="الزمن" v={profile.times.map(name)} />
          {profile.targets.length > 0 && <Line k="المستهدفات" v={profile.targets.map(name)} />}
          <p className="mt-2 text-xs text-muted"><span className="num">{profile.rows}</span> صف · <span className="num">{profile.columns.length}</span> عمود{profile.duplicates ? <> · <span className="num">{profile.duplicates}</span> مكرر</> : null}</p>
        </div>
      </div>

      <div className="card p-4">
        <p className="font-medium">الأسئلة التي تجيب عنها هذه البيانات</p>
        <p className="mb-3 text-xs text-muted">مرتبة حسب الأهمية للتنفيذي وجودة البيانات. لكل سؤال: الرسم المختار، ونقاطه، والبدائل، والأشكال المرفوضة مع السبب.</p>
        <ul className="flex flex-col gap-2">
          {qs.map((q) => {
            const best = q.candidates[0];
            const isOpen = open === q.id;
            return (
              <li key={q.id} className="rounded-xl border border-outline">
                <button className="flex w-full items-center gap-3 p-3 text-right" onClick={() => setOpen(isOpen ? null : q.id)} aria-expanded={isOpen}>
                  <span className="num flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs">{q.importance}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{q.text}</span>
                    {best && <span className="block text-xs text-muted">الأنسب: {chartDef(best.visual.type).label} · {best.score} نقطة</span>}
                  </span>
                  <ChevronDown className={`size-4 shrink-0 text-muted transition ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {isOpen && (
                  <div className="border-t border-outline p-3 text-sm">
                    {q.candidates.map((c, i) => (
                      <div key={c.id} className={`mb-2 rounded-lg p-2 ${i === 0 ? "bg-primary-container/40" : "bg-surface-2"}`}>
                        <p className="font-medium">{i === 0 ? "✓ " : ""}{chartDef(c.visual.type).label} — <span className="num">{c.score}</span> نقطة</p>
                        <p className="text-xs text-muted">{c.factors.map((f) => `${f.name} ${f.points > 0 ? "+" : ""}${f.points}`).join(" · ")}</p>
                        {c.reasons.map((r) => <p key={r} className="mt-1">{r}</p>)}
                        {c.limitations.map((r) => <p key={r} className="mt-1 text-xs text-warn">حدود: {r}</p>)}
                      </div>
                    ))}
                    {q.rejected.map((r) => (
                      <p key={r.type + r.reason} className="text-xs text-muted">✗ {chartDef(r.type).label}: {r.reason}</p>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Line({ k, v }: { k: string; v: string[] }) {
  return <p className="mt-1"><span className="text-muted">{k}:</span> {v.length ? v.join("، ") : "—"}</p>;
}
