"use client";
import { DatasetOptions } from "@/components/dataset-options";

import { Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import { History, MessageSquarePlus, SendHorizontal, Sparkles, Trash2 } from "lucide-react";
import { AiError, api } from "@/lib/api";
import type { AiScope, ChatMsg, Conversation, DatasetMeta, Org } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, Sheet, Skeleton } from "@/components/ui";
import { Markdown } from "@/components/markdown";

const SUGGESTIONS = [
  "ما أهم ثلاثة مؤشرات تحتاج تدخلاً هذا الشهر؟",
  "أي التجمعات أفضل أداءً، وأين الفجوة الأكبر؟",
  "لخّص الوضع في خمسة أسطر لاجتماع مجلس الإدارة",
  "ما الذي تحسّن مقارنة بالعام الماضي؟",
];

function scopeKey(s: AiScope) {
  return s.type === "dataset" ? `ds:${s.id}` : s.type === "kpi" ? `kpi:${s.org ?? ""}` : "kpi:";
}
function parseScope(k: string): AiScope {
  if (k.startsWith("ds:")) return { type: "dataset", id: k.slice(3) };
  const org = k.slice(4);
  return { type: "kpi", org: org || null, period: null };
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Assistant />
    </Suspense>
  );
}

function Assistant() {
  const params = useSearchParams();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [datasets, setDatasets] = useState<DatasetMeta[]>([]);
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [convId, setConvId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [scope, setScope] = useState<string>(params.get("dataset") ? `ds:${params.get("dataset")}` : "kpi:");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ configured: boolean; used_today: number; limit: number } | null>(null);
  const [history, setHistory] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const loadConvs = useCallback(() => api.conversations().then(setConvs).catch(() => setConvs([])), []);

  useEffect(() => {
    api.orgs().then(setOrgs).catch(() => {});
    api.datasets().then((d) => setDatasets(d.filter((x) => x.status !== "rejected"))).catch(() => {});
    api.aiStatus().then(setStatus).catch(() => {});
    loadConvs();
  }, [loadConvs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  async function open(c: Conversation) {
    setHistory(false);
    setError(null);
    try {
      const r = await api.conversation(c.id);
      setConvId(r.id);
      setMsgs(r.messages);
      if (r.scope) setScope(scopeKey(r.scope));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function fresh() {
    setConvId(null);
    setMsgs([]);
    setError(null);
    setHistory(false);
    setTimeout(() => taRef.current?.focus(), 50);
  }

  async function remove(c: Conversation) {
    await api.deleteConversation(c.id).catch(() => {});
    if (c.id === convId) fresh();
    loadConvs();
  }

  async function send(q?: string) {
    const message = (q ?? text).trim();
    if (!message || busy) return;
    setText("");
    setError(null);
    setMsgs((m) => [...m, { role: "user", content: message }]);
    setBusy(true);
    try {
      const r = await api.aiChat(message, parseScope(scope), convId);
      setConvId(r.conversation_id);
      setMsgs((m) => [...m, { role: "assistant", content: r.reply }]);
      loadConvs();
      api.aiStatus().then(setStatus).catch(() => {});
    } catch (e) {
      const err = e as AiError;
      setError(err.code === "ai_not_configured" ? "المساعد غير مفعّل بعد: يلزم إضافة ANTHROPIC_API_KEY في أسرار Supabase." : err.message);
      setMsgs((m) => m.slice(0, -1));
      setText(message);
    } finally {
      setBusy(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  }

  const clusters = orgs.filter((o) => o.type === "cluster");
  const ConvList = (
    <div className="flex flex-col gap-1">
      <button onClick={fresh} className="btn btn-tonal mb-2 w-full"><MessageSquarePlus className="size-4" aria-hidden /> محادثة جديدة</button>
      {convs === null ? (
        Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)
      ) : convs.length === 0 ? (
        <p className="px-2 py-4 text-center text-sm text-muted">لا توجد محادثات سابقة</p>
      ) : (
        convs.map((c) => (
          <div key={c.id} className={`group flex items-center gap-1 rounded-2xl ${c.id === convId ? "bg-primary-container" : "hover:bg-surface-2"}`}>
            <button onClick={() => open(c)} className="min-w-0 flex-1 px-3 py-2.5 text-right">
              <p className={`truncate text-sm font-medium ${c.id === convId ? "text-on-primary-container" : ""}`}>{c.title}</p>
              <p className="text-[0.7rem] text-muted">{fmtDateTime(c.updated_at)}</p>
            </button>
            <button onClick={() => remove(c)} aria-label="حذف المحادثة" className="ml-1 rounded-full p-2 text-muted opacity-60 hover:bg-bad-bg hover:text-bad hover:opacity-100">
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))
      )}
    </div>
  );

  return (
    <div className="lg:grid lg:grid-cols-[260px_1fr] lg:gap-6">
      <aside className="hidden lg:block">
        <div className="sticky top-8 max-h-[calc(100dvh-4rem)] overflow-y-auto pl-1 scroll-thin">{ConvList}</div>
      </aside>

      <section className="flex min-h-[calc(100dvh-9rem)] min-w-0 flex-col lg:min-h-[calc(100dvh-5rem)]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-primary text-on-primary"><Sparkles className="size-5" aria-hidden /></span>
            <div>
              <h1 className="text-xl font-bold leading-tight">مستشار صحة</h1>
              <p className="text-xs text-muted">تحليل موجز للتنفيذيين · يتذكر سياق المحادثة</p>
            </div>
          </div>
          <button className="btn btn-outline lg:hidden" onClick={() => setHistory(true)}><History className="size-4" aria-hidden /> المحادثات</button>
        </div>

        {status && !status.configured && (
          <div className="mb-4"><Alert>المساعد غير مفعّل بعد. أضيفي <span className="num">ANTHROPIC_API_KEY</span> في Supabase ← Edge Functions ← Secrets.</Alert></div>
        )}

        <div className="flex-1">
          {msgs.length === 0 ? (
            <div className="flex flex-col items-center px-2 pt-6 text-center sm:pt-12">
              <p className="text-lg font-semibold">بماذا أساعدك اليوم؟</p>
              <p className="mt-1 max-w-md text-sm text-muted">اسألي عن المؤشرات أو عن أي مجموعة بيانات. الإجابات مختصرة ومبنية على الأرقام المعتمدة فقط.</p>
              <div className="mt-6 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} disabled={busy}
                    className="card px-4 py-3 text-right text-sm transition hover:border-primary hover:bg-primary-container/30">{s}</button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="flex flex-col gap-4 pb-4">
              {msgs.map((m, i) =>
                m.role === "user" ? (
                  <li key={i} className="flex justify-start">
                    <div className="max-w-[85%] rounded-3xl rounded-tr-md bg-primary-container px-4 py-2.5 text-on-primary-container whitespace-pre-wrap">{m.content}</div>
                  </li>
                ) : (
                  <li key={i} className="flex justify-end">
                    <div className="card w-full max-w-[min(100%,46rem)] rounded-tl-md px-4 py-3.5 sm:px-5">
                      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-primary"><Sparkles className="size-3.5" aria-hidden /> مستشار صحة</p>
                      <Markdown text={m.content} />
                    </div>
                  </li>
                ),
              )}
              {busy && (
                <li className="flex justify-end">
                  <div className="card flex items-center gap-2 px-4 py-3 text-sm text-muted">
                    <span className="flex gap-1">{[0, 1, 2].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-primary" style={{ animationDelay: `${d * 120}ms` }} />)}</span>
                    يحلل البيانات…
                  </div>
                </li>
              )}
            </ol>
          )}
          <div ref={endRef} />
        </div>

        {error && <div className="mb-3"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}

        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 -mx-1 bg-surface/95 px-1 pt-2 pb-1 backdrop-blur lg:bottom-4">
          <div className="card p-2 shadow-sm">
            <div className="flex items-center gap-2 px-2 pb-2">
              <label htmlFor="scope" className="shrink-0 text-xs text-muted">عن:</label>
              <select id="scope" value={scope} onChange={(e) => setScope(e.target.value)}
                className="min-w-0 flex-1 truncate rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink">
                <optgroup label="المؤشرات">
                  <option value="kpi:">المؤشرات · الشبكة كاملة</option>
                  {clusters.map((c) => <option key={c.code} value={`kpi:${c.code}`}>المؤشرات · {c.name}</option>)}
                  {orgs.filter((o) => o.type === "hospital").map((h) => <option key={h.code} value={`kpi:${h.code}`}>المؤشرات · {h.name}</option>)}
                </optgroup>
                {datasets.length > 0 && (
                  <optgroup label="مجموعات البيانات">
                    <DatasetOptions list={datasets} prefix="ds:" />
                  </optgroup>
                )}
              </select>
              {status && status.configured && <span className="num hidden shrink-0 text-[0.7rem] text-muted sm:inline">{status.used_today}/{status.limit}</span>}
            </div>
            <div className="flex items-end gap-2">
              <textarea
                ref={taRef}
                value={text}
                onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 160) + "px"; }}
                onKeyDown={onKey}
                rows={1}
                placeholder="اكتبي سؤالك…"
                className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl bg-transparent px-3 py-2.5 text-[0.95rem] outline-none"
                aria-label="رسالتك"
              />
              <button onClick={() => send()} disabled={busy || !text.trim()} aria-label="إرسال"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition disabled:opacity-40">
                <SendHorizontal className="size-5 -scale-x-100" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      </section>

      <Sheet open={history} onClose={() => setHistory(false)} title="المحادثات">{ConvList}</Sheet>
    </div>
  );
}
