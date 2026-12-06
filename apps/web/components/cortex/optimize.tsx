"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { AiError, api } from "@/lib/api";
import type { DatasetFull, Widget } from "@/lib/types";
import { applyProposal, deterministicProposal, type Proposal } from "@/lib/cortex/layout";
import { chartDef, compatible } from "@/lib/cortex/charts";
import { profileDataset } from "@/lib/cortex/profile";
import { Alert, Sheet, Skeleton } from "../ui";

const SZ: Record<string, string> = { s: "ربع", m: "نصف", l: "ثلثان", full: "كامل" };

export function OptimizeDialog({ dashboardId, layout, data, onClose, onApply }: {
  dashboardId: string; layout: Widget[]; data: Record<string, DatasetFull | { error: string }>;
  onClose: () => void; onApply: (next: Widget[]) => void;
}) {
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [source, setSource] = useState<"ai" | "engine">("ai");
  const [note, setNote] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [next, setNext] = useState<Widget[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  const validate = useCallback((p: Proposal) => {
    const errs: string[] = [];
    // re-typing must still fit the data
    const types = { ...(p.types ?? {}) };
    for (const [id, t] of Object.entries(types)) {
      const w = layout.find((x) => x.id === id);
      const ds = w && w.kind === "chart" ? data[w.dataset_id] : undefined;
      if (!w || w.kind !== "chart" || !ds || "error" in ds) { delete types[id]; continue; }
      const c = compatible({ ...w.visual, type: t }, profileDataset(ds.rows, ds.columns));
      if (!c.ok) { errs.push(`رُفض تغيير «${w.visual.title}» إلى ${chartDef(t)?.label ?? t}: ${c.reason}`); delete types[id]; }
    }
    const r = applyProposal(layout, { ...p, types });
    setNext(r.layout);
    setErrors([...r.validation.errors, ...errs]);
    setProposal({ ...p, types });
    return r.validation.ok;
  }, [layout, data]);

  const run = useCallback(async () => {
    setState("loading");
    setNote(null);
    const widgets = layout.map((w) => w.kind === "section" ? { id: w.id, kind: "section", title: w.title } : {
      id: w.id, kind: "chart", type: w.visual.type, title: w.visual.title, size: w.size, x: w.visual.x, y: w.visual.y, group: w.visual.group, agg: w.visual.agg,
      dataset: (data[w.dataset_id] as DatasetFull | undefined)?.name,
    });
    try {
      const r = await api.cortexOptimize(dashboardId, widgets);
      setSource("ai");
      if (!validate(r.proposal)) setNote("في اقتراح الذكاء الاصطناعي أخطاء؛ عُرض ما يصح منه دون حذف أي رسم.");
    } catch (e) {
      setSource("engine");
      setNote((e as AiError).code === "ai_not_configured" ? "الذكاء الاصطناعي غير مفعّل؛ هذا اقتراح محرك القواعد." : `تعذّر الذكاء الاصطناعي (${(e as Error).message})؛ هذا اقتراح محرك القواعد.`);
      validate(deterministicProposal(layout));
    }
    setState("ready");
  }, [layout, data, dashboardId, validate]);

  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet open onClose={onClose} title="رتّب لوحة المعلومات بالذكاء الاصطناعي">
      {state === "loading" ? (
        <div className="grid gap-2"><p className="text-sm text-muted">يفحص العناصر وأهميتها وأحجامها ويقترح ترتيباً…</p><Skeleton className="h-40" /></div>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <p className="flex items-center gap-1.5 font-medium"><Sparkles className="size-4 text-primary" aria-hidden /> {source === "ai" ? "اقتراح الذكاء الاصطناعي" : "اقتراح المحرك"}</p>
          {note && <Alert>{note}</Alert>}
          {proposal?.summary && <p>{proposal.summary}</p>}
          {!!proposal?.changes?.length && <ul className="list-disc pr-5 text-muted">{proposal.changes.slice(0, 10).map((c) => <li key={c}>{c}</li>)}</ul>}
          {errors.length > 0 && <div className="rounded-xl bg-warn-bg p-2 text-xs text-warn">{errors.map((e) => <p key={e}>• {e}</p>)}</div>}
          <div className="grid grid-cols-2 gap-3">
            <Mini title="قبل" layout={layout} />
            <Mini title="بعد" layout={next} />
          </div>
          <p className="text-xs text-muted">لم يُحذف أي رسم، ولا تتغير الحسابات أو البيانات — الترتيب والأحجام والأقسام فقط.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary flex-1" onClick={() => onApply(next)}>تطبيق</button>
            <button className="btn btn-outline" onClick={run}><RefreshCw className="size-4" aria-hidden /> اقتراح جديد</button>
            <button className="btn btn-outline" onClick={onClose}>رفض</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Mini({ title, layout }: { title: string; layout: Widget[] }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{title}</p>
      <ol className="grid max-h-80 grid-cols-4 gap-1 overflow-y-auto rounded-xl bg-surface-2 p-2 scroll-thin">
        {layout.map((w) => w.kind === "section" ? (
          <li key={w.id} className="col-span-4 mt-1 truncate text-[0.7rem] font-bold">{w.title}</li>
        ) : (
          <li key={w.id} title={`${w.visual.title} · ${SZ[w.size]}`}
            className={`truncate rounded-md bg-surface-1 px-1.5 py-1 text-[0.65rem] ${w.size === "s" ? "col-span-1" : w.size === "m" ? "col-span-2" : w.size === "l" ? "col-span-3" : "col-span-4"}`}>
            {w.visual.title}
          </li>
        ))}
      </ol>
    </div>
  );
}
