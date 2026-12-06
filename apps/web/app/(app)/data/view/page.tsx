"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, MessageSquareText, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { AiError, api } from "@/lib/api";
import type { DatasetFull, VizSpec } from "@/lib/types";
import { fallbackViz } from "@/lib/viz";
import { fmtDateTime } from "@/lib/format";
import { Alert, Skeleton, SyntheticBanner } from "@/components/ui";
import { VizView } from "@/components/vizview";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <DatasetView />
    </Suspense>
  );
}

function DatasetView() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const { me } = useAuth();
  const [ds, setDs] = useState<DatasetFull | null>(null);
  const [spec, setSpec] = useState<VizSpec | null>(null);
  const [source, setSource] = useState<"ai" | "auto" | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAi = useCallback(async (d: DatasetFull) => {
    setBusy(true);
    setAiNote(null);
    try {
      const r = await api.aiViz(d.id);
      setSpec(r.viz);
      setSource("ai");
    } catch (e) {
      const err = e as AiError;
      setAiNote(err.code === "ai_not_configured" ? "الذكاء الاصطناعي غير مفعّل بعد؛ يظهر عرض تلقائي مبني على أنواع الأعمدة." : err.message);
      setSpec((s) => s ?? fallbackViz(d.columns, d.name));
      setSource((s) => s ?? "auto");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    api
      .dataset(id)
      .then((d) => {
        setDs(d);
        if (d.viz && d.viz.visuals?.length) {
          setSpec(d.viz);
          setSource(d.viz_source === "ai" ? "ai" : "auto");
        } else runAi(d);
      })
      .catch((e) => setError(e.message));
  }, [id, runAi]);

  async function remove() {
    if (!ds || !confirm(`حذف «${ds.name}» نهائياً؟`)) return;
    try {
      await api.deleteDataset(ds.id);
      router.replace("/data");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!ds) return <div className="grid gap-3"><Skeleton className="h-12 w-72" /><Skeleton className="h-32" /><Skeleton className="h-72" /></div>;

  return (
    <div>
      <Link href="/data" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowRight className="size-4" aria-hidden /> مجموعات البيانات
      </Link>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-[1.45rem] leading-tight font-bold sm:text-[1.7rem]">{ds.name}</h1>
          {spec?.headline && spec.headline !== ds.name && <p className="mt-1 font-medium text-primary">{spec.headline}</p>}
          <p className="mt-1 text-sm text-muted">
            {ds.description ? `${ds.description} · ` : ""}<span className="num">{ds.rows_count.toLocaleString("en-US")}</span> صف
            {ds.status !== "published" && " · بانتظار الاعتماد (معاينة)"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {me && can.viewData(me.roles) && (
            <Link href={`/assistant?dataset=${ds.id}`} className="btn btn-tonal"><MessageSquareText className="size-4" aria-hidden /> اسألي المساعد</Link>
          )}
          <button className="btn btn-outline" onClick={() => runAi(ds)} disabled={busy}>
            {busy ? <RefreshCw className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {busy ? "يحلل البيانات…" : "اقتراح جديد بالذكاء الاصطناعي"}
          </button>
          {me && (can.admin(me.roles)) && (
            <button className="btn btn-outline text-bad" onClick={remove} aria-label="حذف"><Trash2 className="size-4" aria-hidden /></button>
          )}
        </div>
      </div>

      {ds.synthetic && <SyntheticBanner />}
      {aiNote && <div className="mb-4"><Alert>{aiNote}</Alert></div>}
      {source && (
        <p className="mb-3 flex items-center gap-1.5 text-xs text-muted">
          <Sparkles className="size-3.5 text-primary" aria-hidden />
          {source === "ai" ? "طريقة العرض اختارها الذكاء الاصطناعي؛ الأرقام محسوبة مباشرة من البيانات." : "عرض تلقائي حسب أنواع الأعمدة."}
          {ds.viz_at && source === "ai" && <> · {fmtDateTime(ds.viz_at)}</>}
        </p>
      )}

      {spec ? <VizView spec={spec} rows={ds.rows} columns={ds.columns} /> : <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>}
    </div>
  );
}
