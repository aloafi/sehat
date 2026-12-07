"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, MessageCircleQuestion, RefreshCw, SendHorizontal, Sparkles } from "lucide-react";
import { AiError, api } from "@/lib/api";
import type { ChatMsg, DatasetFull, Visual, Widget } from "@/lib/types";
import { DataTable, KpiTrend, KpiValue, VisualChart, aggName } from "./vizview";
import { defaultAgg } from "@/lib/viz";
import { Markdown } from "./markdown";
import { Skeleton } from "./ui";
import { ViewSwitcher } from "./view-switcher";

export const sizeClass: Record<string, string> = {
  s: "col-span-6 xl:col-span-3",
  m: "col-span-12 xl:col-span-6",
  l: "col-span-12 xl:col-span-8",
  full: "col-span-12",
};

/** Loads each dataset once and shares rows across widgets. */
export function useDatasets(ids: string[]) {
  const [map, setMap] = useState<Record<string, DatasetFull | { error: string }>>({});
  const key = [...new Set(ids)].sort().join(",");
  useEffect(() => {
    const need = key.split(",").filter((id) => id && !map[id]);
    need.forEach((id) =>
      api.dataset(id).then((d) => setMap((m) => ({ ...m, [id]: d }))).catch((e) => setMap((m) => ({ ...m, [id]: { error: (e as Error).message } }))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return map;
}

export function DashboardView({ dashboardId, layout, interactive = true }: { dashboardId: string; layout: Widget[]; interactive?: boolean }) {
  const data = useDatasets(layout.filter((w) => w.kind === "chart").map((w) => (w as { dataset_id: string }).dataset_id));
  return (
    <div className="grid grid-cols-12 gap-4">
      {layout.map((w) =>
        w.kind === "section" ? (
          <h2 key={w.id} className="col-span-12 mt-4 border-b border-outline pb-2 text-lg font-medium first:mt-0">{w.title}</h2>
        ) : (
          <div key={w.id} className={sizeClass[w.size] ?? sizeClass.m}>
            <WidgetCard dashboardId={dashboardId} widget={w} ds={data[w.dataset_id]} interactive={interactive} />
          </div>
        ),
      )}
    </div>
  );
}

export function WidgetCard({
  dashboardId, widget, ds, interactive, toolbar, onRetype, onDuplicate,
}: {
  dashboardId: string;
  widget: Extract<Widget, { kind: "chart" }>;
  ds: DatasetFull | { error: string } | undefined;
  interactive: boolean;
  toolbar?: React.ReactNode;
  /** Studio: persist the new view. Without it (CEO view) the switch is a temporary look for this session. */
  onRetype?: (v: Visual) => void;
  onDuplicate?: (v: Visual) => void;
}) {
  const [temp, setTemp] = useState<Visual | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const hideValue = (val: string) => {
    const n = { ...v, hide: [...new Set([...(v.hide ?? []), val])] };
    if (onRetype) onRetype(n); else setTemp(n);
    setPicked(null);
  };
  const v = temp ?? widget.visual;
  const isKpi = v.type === "kpi";
  return (
    <article className="card flex h-full flex-col p-4 sm:p-5">
      {toolbar && <div className="-mx-2 -mt-2 mb-2 flex items-center justify-between gap-1 border-b border-outline pb-2">{toolbar}</div>}
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className={`font-medium leading-snug ${isKpi ? "text-sm text-muted" : "text-[0.98rem]"}`}>{v.title}</h3>
          {!isKpi && ds && !("error" in ds) && (
            <p className="mt-0.5 truncate text-xs text-muted">
              {ds.name}{v.y ? ` · ${aggName(v.agg ?? defaultAgg(v.y))} ${v.y}` : v.agg === "count" ? " · عدد السجلات" : ""}{ds.synthetic ? " · بيانات تجريبية" : ""}
            </p>
          )}
        </div>
        {ds && !("error" in ds) && (
          <ViewSwitcher v={v} ds={ds}
            changed={onRetype ? !!widget.orig && JSON.stringify([widget.orig.type, widget.orig.gaugeStyle]) !== JSON.stringify([v.type, v.gaugeStyle]) : !!temp}
            onChange={(n) => (onRetype ? onRetype(n) : setTemp(n))}
            onDuplicate={onDuplicate}
            onReset={() => (onRetype ? widget.orig && onRetype(widget.orig) : setTemp(null))} />
        )}
      </header>
      {temp && !onRetype && <p className="mt-1 text-[0.7rem] text-primary">عرض مؤقت لكِ فقط — اللوحة المنشورة لم تتغير</p>}
      {v.hide && v.hide.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[0.7rem] text-muted">
          <span>مخفي من الرسم:</span>
          {v.hide.map((h) => (
            <button key={h} className="chip bg-surface-2 text-muted hover:text-ink" title="إظهار"
              onClick={() => { const n = { ...v, hide: v.hide!.filter((x) => x !== h) }; if (!n.hide.length) delete (n as { hide?: string[] }).hide; if (onRetype) onRetype(n); else setTemp(n); }}>
              {h} ×
            </button>
          ))}
        </div>
      )}
      <div className={`${isKpi ? "mt-3" : "mt-3 min-h-[220px]"} flex-1`}>
        {!ds ? (
          <Skeleton className={isKpi ? "h-10 w-32" : "h-[260px]"} />
        ) : "error" in ds ? (
          <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">مصدر بيانات هذا الرسم غير متاح — ربما حُذف أو لم يُعتمد بعد. افتحي «تعديل اللوحة» لحذفه أو اختيار مصدراً آخر.</p>
        ) : isKpi ? (
          <>
            <KpiValue v={v} rows={ds.rows} />
            <KpiTrend v={v} rows={ds.rows} columns={ds.columns} />
            <p className="mt-2 text-xs text-muted">{v.share ? `نسبة من سجلات «${v.share.column}»` : v.y ? `${aggName(v.agg ?? defaultAgg(v.y))} · ${v.y}` : "عدد السجلات"}{ds.synthetic ? " · تجريبية" : ""}</p>
          </>
        ) : v.type === "table" ? (
          <DataTable rows={ds.rows} columns={ds.columns} />
        ) : (
          <>
            <VisualChart v={v} rows={ds.rows} columns={ds.columns} onPick={setPicked} />
            {picked !== null && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm" role="status">
                <span>«<b>{picked}</b>»</span>
                <span className="flex-1" />
                <button className="btn btn-danger min-h-8 px-3 text-xs" onClick={() => hideValue(picked)}>إخفاء من الرسم</button>
                <button className="btn btn-outline min-h-8 px-3 text-xs" onClick={() => setPicked(null)}>إلغاء</button>
              </div>
            )}
          </>
        )}
      </div>
      {interactive && ds && !("error" in ds) && !isKpi && <InsightAndChat dashboardId={dashboardId} widgetId={widget.id} title={v.title} />}
    </article>
  );
}

function InsightAndChat({ dashboardId, widgetId, title }: { dashboardId: string; widgetId: string; title: string }) {
  const [insight, setInsight] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "off" | "error">("loading");
  const [open, setOpen] = useState(false);

  const load = (refresh = false) => {
    setState("loading");
    api
      .aiInsight(dashboardId, widgetId, refresh)
      .then((r) => { setInsight(r.text); setState("ok"); })
      .catch((e: AiError) => setState(e.code === "ai_not_configured" ? "off" : "error"));
  };
  useEffect(() => load(), [dashboardId, widgetId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <footer className="mt-3 border-t border-outline pt-3">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1 text-sm leading-relaxed">
          {state === "loading" && <div className="grid gap-1.5 pt-1"><div className="skeleton h-3 w-11/12" /><div className="skeleton h-3 w-2/3" /></div>}
          {state === "ok" && <p>{insight}</p>}
          {state === "off" && <p className="text-muted">القراءة الذكية تظهر بعد تفعيل مفتاح الذكاء الاصطناعي.</p>}
          {state === "error" && (
            <button className="text-muted hover:text-ink" onClick={() => load()}>تعذّرت القراءة الذكية — إعادة المحاولة</button>
          )}
        </div>
        {state === "ok" && (
          <button onClick={() => load(true)} aria-label="تحديث القراءة" className="rounded-full p-1 text-muted hover:bg-surface-2"><RefreshCw className="size-3.5" /></button>
        )}
      </div>
      {state !== "off" && (
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-primary hover:bg-primary-container/60"
        >
          <MessageCircleQuestion className="size-4" aria-hidden /> اسأل عن هذا الرسم
          <ChevronDown className={`size-4 transition ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      )}
      {open && <ChartChat dashboardId={dashboardId} widgetId={widgetId} title={title} />}
    </footer>
  );
}

function ChartChat({ dashboardId, widgetId, title }: { dashboardId: string; widgetId: string; title: string }) {
  const key = `${dashboardId}:${widgetId}`;
  const [conv, setConv] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.widgetConversation(key).then((c) => { setConv(c?.id ?? null); setMsgs(c?.messages ?? []); }).catch(() => setMsgs([]));
  }, [key]);
  useEffect(() => end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), [msgs, busy]);

  const suggestions = useMemo(() => ["ما أهم ما يقوله هذا الرسم؟", "أين المشكلة الأكبر؟", "ماذا تقترح أن أفعل؟"], []);

  async function send(q?: string) {
    const m = (q ?? text).trim();
    if (!m || busy) return;
    setText("");
    setErr(null);
    setMsgs((x) => [...(x ?? []), { role: "user", content: m }]);
    setBusy(true);
    try {
      const r = await api.aiChat(m, { type: "widget", key, dashboard_id: dashboardId, widget_id: widgetId }, conv);
      setConv(r.conversation_id);
      setMsgs((x) => [...(x ?? []), { role: "assistant", content: r.reply }]);
    } catch (e) {
      setErr((e as Error).message);
      setMsgs((x) => (x ?? []).slice(0, -1));
      setText(m);
    } finally {
      setBusy(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  }

  return (
    <div className="mt-2 rounded-2xl bg-surface-2 p-3">
      {msgs === null ? (
        <Skeleton className="h-10" />
      ) : msgs.length === 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button key={s} onClick={() => send(s)} disabled={busy}
              className="rounded-full border border-outline-strong bg-surface-1 px-3 py-1.5 text-xs hover:border-primary hover:text-primary">{s}</button>
          ))}
        </div>
      ) : (
        <ol className="flex max-h-80 flex-col gap-2.5 overflow-y-auto pl-1 scroll-thin" aria-label={`محادثة عن ${title}`}>
          {msgs.map((m, i) =>
            m.role === "user" ? (
              <li key={i} className="max-w-[90%] self-start rounded-2xl rounded-tr-sm bg-primary-container px-3 py-2 text-sm text-on-primary-container">{m.content}</li>
            ) : (
              <li key={i} className="self-end rounded-2xl rounded-tl-sm bg-surface-1 px-3 py-2 text-sm"><Markdown text={m.content} compact /></li>
            ),
          )}
          {busy && <li className="self-end rounded-2xl bg-surface-1 px-3 py-2 text-xs text-muted">يحلل…</li>}
          <div ref={end} />
        </ol>
      )}
      {err && <p className="mt-2 text-xs text-bad">{err}</p>}
      <div className="mt-2 flex items-center gap-2 rounded-full bg-surface-1 py-1 pr-4 pl-1">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} placeholder="اسأل عن هذا الرسم…"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none" aria-label="سؤالك عن الرسم" />
        <button onClick={() => send()} disabled={busy || !text.trim()} aria-label="إرسال"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-40">
          <SendHorizontal className="size-4 -scale-x-100" aria-hidden />
        </button>
      </div>
    </div>
  );
}
