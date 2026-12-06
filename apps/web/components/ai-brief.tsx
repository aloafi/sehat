"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquareText, RefreshCw, Sparkles } from "lucide-react";
import { AiError, api } from "@/lib/api";
import { Markdown } from "./markdown";

export function AiBrief({ org, period }: { org: string | null; period: string }) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { setText(null); setErr(null); }, [org, period]);

  async function run() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.aiBrief(org, period);
      setText(r.text);
    } catch (e) {
      const x = e as AiError;
      setErr(x.code === "ai_not_configured" ? "المساعد غير مفعّل بعد: يلزم إضافة مفتاح Anthropic في أسرار Supabase." : x.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card relative mb-5 overflow-hidden p-4 sm:p-5" aria-label="الموجز التنفيذي">
      <div className="pointer-events-none absolute -top-16 -left-16 size-48 rounded-full bg-primary/10 blur-2xl" aria-hidden />
      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-on-primary"><Sparkles className="size-4.5" aria-hidden /></span>
          <div>
            <h2 className="font-bold leading-tight">الموجز التنفيذي</h2>
            <p className="text-xs text-muted">قراءة مختصرة يكتبها الذكاء الاصطناعي من الأرقام المعتمدة</p>
          </div>
        </div>
        <div className="flex gap-2">
          {text && (
            <Link href="/assistant" className="btn btn-outline min-h-10"><MessageSquareText className="size-4" aria-hidden /> ناقشيه</Link>
          )}
          <button className={`btn min-h-10 ${text ? "btn-outline" : "btn-primary"}`} onClick={run} disabled={busy || !period}>
            {busy ? <RefreshCw className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {busy ? "يحلل…" : text ? "تحديث" : "توليد الموجز"}
          </button>
        </div>
      </div>
      {err && <p className="relative mt-3 text-sm text-bad">{err}</p>}
      {busy && !text && (
        <div className="relative mt-4 grid gap-2">{[90, 75, 82, 60].map((w) => <div key={w} className="skeleton h-3.5" style={{ width: `${w}%` }} />)}</div>
      )}
      {text && <div className="relative mt-4 border-t border-outline pt-4"><Markdown text={text} /></div>}
    </section>
  );
}
