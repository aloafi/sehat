"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, CircleHelp, Lightbulb, Maximize2, Sparkles, Target, X } from "lucide-react";
import type { Brief, Consult, Finding, Tone } from "@/lib/cortex/findings";
import { fmtPct, fmtVal } from "@/lib/cortex/findings";
import { periodLabel } from "@/lib/format";
import { InsightChart, type Theme } from "./insight-chart";
import { InsightNetwork } from "./insight-network";

export const KIND_AR: Record<Finding["kind"], string> = { headline: "مؤشر", trend: "الاتجاه", concentration: "التركّز", mover: "محرّكات التغيّر", spread: "فجوة الأداء", target: "المستهدف", status: "الحالة" };
const TONE_AR: Record<Tone, string> = { good: "إيجابي", warn: "يستحق الانتباه", bad: "خطر", neutral: "معلومة" };
const TONE_CLS: Record<Tone, string> = { good: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300", warn: "bg-amber-500/15 text-amber-700 dark:text-amber-300", bad: "bg-red-500/15 text-red-600 dark:text-red-300", neutral: "bg-sky-500/15 text-sky-700 dark:text-sky-300" };
const TONE_DARK: Record<Tone, string> = { good: "bg-emerald-400/15 text-emerald-300", warn: "bg-amber-400/15 text-amber-300", bad: "bg-red-400/15 text-red-300", neutral: "bg-sky-400/15 text-sky-300" };
const HORIZON: Record<string, string> = { now: "فوراً", "30d": "خلال 30 يوماً", "90d": "خلال 90 يوماً" };

export const titleOf = (f: Finding, c?: Consult | null) => c?.insights[f.id]?.title || f.title;

/* ------------------------------------------------------------------ KPI tile */

export function KpiTile({ f, theme = "light" }: { f: Finding; theme?: Theme }) {
  if (f.chart.kind !== "kpi") return null;
  const ch = f.chart.changePct;
  const dark = theme === "dark";
  return (
    <div className={`flex min-w-0 flex-col rounded-2xl p-4 ${dark ? "bg-white/[.06] ring-1 ring-white/10 backdrop-blur" : "card"}`}>
      <p className={`truncate text-xs ${dark ? "text-slate-300" : "text-muted"}`}>{f.title}</p>
      <div className="mt-1.5 flex items-baseline gap-2">
        <p className={`num text-[2rem] leading-none font-bold tracking-tight ${dark ? "text-white" : ""}`}>{fmtVal(f.chart.value)}{f.chart.share || f.chart.unit === "%" ? "٪" : ""}</p>
        {ch !== null && (
          <span className={`chip ${dark ? TONE_DARK[f.tone] : TONE_CLS[f.tone]}`}>
            {ch >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}<span className="num">{fmtPct(ch)}</span>
          </span>
        )}
      </div>
      <p className={`mt-1 truncate text-[11px] ${dark ? "text-slate-400" : "text-muted"}`}>{f.detail}</p>
      {f.chart.spark.length >= 2 && <div className="mt-2"><InsightChart data={f.chart} theme={theme} tone={f.tone} height={46} /></div>}
    </div>
  );
}

/* ------------------------------------------------------------------ insight card */

export function InsightCard({ f, n, consult, theme = "light", big }: { f: Finding; n: number; consult?: Consult | null; theme?: Theme; big?: boolean }) {
  const c = consult?.insights[f.id];
  const dark = theme === "dark";
  return (
    <article id={`ins-${f.id}`} className={`scroll-mt-24 ${dark ? "" : "card p-4 sm:p-6"}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`flex size-7 items-center justify-center rounded-full text-sm font-bold ${dark ? "bg-white text-slate-900" : "bg-primary text-on-primary"}`}>{n}</span>
        <span className={dark ? "text-slate-400" : "text-muted"}>{KIND_AR[f.kind]}</span>
        <span className={`chip ${dark ? TONE_DARK[f.tone] : TONE_CLS[f.tone]}`}>{TONE_AR[f.tone]}</span>
      </div>
      <h3 className={`mt-3 font-bold leading-snug text-balance ${big ? "text-2xl sm:text-[2rem]" : "text-lg sm:text-xl"} ${dark ? "text-white" : ""}`}>{titleOf(f, consult)}</h3>
      <p className={`mt-1.5 text-sm ${dark ? "text-slate-300" : "text-muted"}`}>{f.detail}</p>
      <div className="mt-4"><InsightChart data={f.chart} theme={theme} tone={f.tone} height={big ? 380 : 290} /></div>
      {(c?.so_what || c?.action) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {c.so_what && (
            <div className={`rounded-xl p-3 ${dark ? "bg-white/[.06]" : "bg-surface-2"}`}>
              <p className={`flex items-center gap-1.5 text-xs font-semibold ${dark ? "text-sky-300" : "text-primary"}`}><Lightbulb className="size-3.5" aria-hidden /> لماذا يهم</p>
              <p className={`mt-1 text-sm ${dark ? "text-slate-200" : ""}`}>{c.so_what}</p>
            </div>
          )}
          {c.action && (
            <div className={`rounded-xl p-3 ${dark ? "bg-emerald-400/10" : "bg-good-bg/60"}`}>
              <p className={`flex items-center gap-1.5 text-xs font-semibold ${dark ? "text-emerald-300" : "text-good"}`}><Target className="size-3.5" aria-hidden /> الإجراء المقترح</p>
              <p className={`mt-1 text-sm ${dark ? "text-slate-200" : ""}`}>{c.action}</p>
            </div>
          )}
        </div>
      )}
      {f.caveat && <p className={`mt-3 flex items-start gap-1.5 text-xs ${dark ? "text-amber-300/90" : "text-warn"}`}><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{f.caveat}</p>}
    </article>
  );
}

/* ------------------------------------------------------------------ SCR */

export function Scr({ c, theme = "light" }: { c: Consult; theme?: Theme }) {
  const dark = theme === "dark";
  const items = [
    { k: "الوضع", v: c.situation, cls: dark ? "border-sky-400/40" : "border-sky-500/50" },
    { k: "التحدي", v: c.complication, cls: dark ? "border-amber-400/40" : "border-amber-500/60" },
    { k: "التوصية", v: c.resolution, cls: dark ? "border-emerald-400/40" : "border-emerald-500/60" },
  ].filter((x) => x.v);
  if (!items.length) return null;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {items.map((x) => (
        <div key={x.k} className={`rounded-2xl border-s-4 p-4 ${x.cls} ${dark ? "bg-white/[.05]" : "bg-surface-1 shadow-sm"}`}>
          <p className={`text-xs font-semibold ${dark ? "text-slate-400" : "text-muted"}`}>{x.k}</p>
          <p className={`mt-1.5 text-[15px] leading-relaxed ${dark ? "text-slate-100" : ""}`}>{x.v}</p>
        </div>
      ))}
    </div>
  );
}

export function Priorities({ c, brief, theme = "light", onJump }: { c: Consult; brief: Brief; theme?: Theme; onJump?: (id: string) => void }) {
  const dark = theme === "dark";
  if (!c.priorities.length) return null;
  const idx = (id: string) => brief.insights.findIndex((f) => f.id === id) + 1;
  return (
    <ol className="grid gap-2.5">
      {c.priorities.map((p, i) => (
        <li key={i} className={`flex items-start gap-3 rounded-2xl p-3.5 ${dark ? "bg-white/[.05]" : "bg-surface-1 shadow-sm ring-1 ring-outline"}`}>
          <span className={`num flex size-8 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${dark ? "bg-white/10 text-white" : "bg-primary-container text-on-primary-container"}`}>{i + 1}</span>
          <div className="min-w-0 flex-1">
            <p className={`text-[15px] ${dark ? "text-slate-100" : ""}`}>{p.text}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className={`chip ${p.horizon === "now" ? (dark ? TONE_DARK.bad : TONE_CLS.bad) : p.horizon === "30d" ? (dark ? TONE_DARK.warn : TONE_CLS.warn) : (dark ? TONE_DARK.neutral : TONE_CLS.neutral)}`}>{HORIZON[p.horizon]}</span>
              {p.ids.map((id) => idx(id) > 0 && (
                <button key={id} onClick={() => onJump?.(id)} className={`chip ${dark ? "bg-white/10 text-slate-300" : "bg-surface-2 text-muted"} hover:underline`}>الاستنتاج {idx(id)}</button>
              ))}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ presentation mode */

type Slide = { key: string; render: () => React.ReactNode };

export function Presenter({ brief, consult, onClose }: { brief: Brief; consult: Consult | null; onClose: () => void }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  const head = consult?.headline || brief.insights[0]?.title || brief.name;

  const slides: Slide[] = useMemo(() => {
    const s: Slide[] = [{
      key: "cover", render: () => (
        <div className="flex h-full flex-col justify-center">
          <p className="flex items-center gap-2 text-sm font-medium text-sky-300"><Sparkles className="size-4" aria-hidden /> إحاطة تنفيذية · {brief.name}</p>
          <h2 className="mt-4 max-w-4xl text-3xl leading-tight font-bold text-balance text-white sm:text-5xl">{head}</h2>
          <p className="mt-4 text-slate-400">{brief.period ? `${periodLabel(brief.period.first)} – ${periodLabel(brief.period.last)} · ` : ""}<span className="num">{brief.rows.toLocaleString("en-US")}</span> سجل · {brief.insights.length} استنتاجات</p>
          <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">{brief.kpis.map((k) => <KpiTile key={k.id} f={k} theme="dark" />)}</div>
        </div>
      ),
    }];
    if (consult && (consult.situation || consult.complication || consult.resolution)) s.push({ key: "scr", render: () => (
      <div className="flex h-full flex-col justify-center">
        <p className="text-sm font-medium text-sky-300">الخلاصة</p>
        <h2 className="mt-3 mb-8 text-2xl font-bold text-white sm:text-4xl">{head}</h2>
        <Scr c={consult} theme="dark" />
      </div>
    ) });
    s.push({ key: "net", render: () => (
      <div className="grid h-full items-center gap-6 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="text-sm font-medium text-sky-300">كيف قرأ النظام البيانات</p>
          <h2 className="mt-3 text-2xl font-bold text-white sm:text-4xl">شبكة الاستنتاجات</h2>
          <p className="mt-3 text-slate-300">كل عقدة خارجية استنتاج محسوب من الأعمدة المتصلة به. حجم العقدة = أثرها، ولونها = معناها.</p>
          <ol className="mt-6 grid gap-2 text-sm text-slate-200">
            {brief.insights.map((f, k) => <li key={f.id} className="flex gap-2"><span className="num w-5 shrink-0 text-slate-500">{k + 1}</span><button className="text-start hover:text-white hover:underline" onClick={() => setI(s.findIndex((x) => x.key === f.id))}>{titleOf(f, consult)}</button></li>)}
          </ol>
        </div>
        <InsightNetwork brief={brief} titles={Object.fromEntries(brief.insights.map((f) => [f.id, titleOf(f, consult)]))} onSelect={(id) => setI(s.findIndex((x) => x.key === id))} />
      </div>
    ) });
    brief.insights.forEach((f, k) => s.push({ key: f.id, render: () => <div className="flex h-full flex-col justify-center"><InsightCard f={f} n={k + 1} consult={consult} theme="dark" big /></div> }));
    if (consult?.priorities.length) s.push({ key: "pri", render: () => (
      <div className="flex h-full flex-col justify-center">
        <p className="text-sm font-medium text-sky-300">ماذا نفعل الآن</p>
        <h2 className="mt-3 mb-6 text-2xl font-bold text-white sm:text-4xl">الأولويات المقترحة</h2>
        <Priorities c={consult} brief={brief} theme="dark" onJump={(id) => setI(s.findIndex((x) => x.key === id))} />
        {consult.questions.length > 0 && (
          <div className="mt-6 rounded-2xl bg-white/[.04] p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400"><CircleHelp className="size-3.5" aria-hidden /> أسئلة للفريق</p>
            <ul className="mt-2 grid gap-1.5 text-slate-200">{consult.questions.map((q, k) => <li key={k}>• {q}</li>)}</ul>
          </div>
        )}
      </div>
    ) });
    return s;
  }, [brief, consult, head]);

  const go = (d: number) => setI((x) => Math.max(0, Math.min(slides.length - 1, x + d)));

  useEffect(() => {
    const el = ref.current;
    try { el?.requestFullscreen?.().catch(() => {}); } catch { /* not allowed: overlay still covers the page */ }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === " " || e.key === "PageDown") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowRight" || e.key === "PageUp") { e.preventDefault(); go(-1); }
      else if (e.key === "Home") setI(0);
      else if (e.key === "End") setI(slides.length - 1);
      else if (e.key === "Escape") onClose();
    };
    const onFs = () => { if (!document.fullscreenElement) { /* user left fullscreen: keep overlay */ } };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = prev;
      try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch { /* ignore */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides.length]);

  return (
    <div ref={ref} dir="rtl" className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-[#060a14] text-white"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx > 0 ? 1 : -1); touch.current = null; }}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_85%_-10%,rgba(59,108,246,.28),transparent),radial-gradient(40rem_30rem_at_0%_110%,rgba(20,184,166,.16),transparent)]" />
      <header className="relative flex items-center gap-3 px-4 pt-3 sm:px-8 sm:pt-5">
        <span className="text-xs text-slate-400">{brief.name}</span>
        <span className="flex-1" />
        <span className="num text-xs text-slate-400">{i + 1} / {slides.length}</span>
        <button onClick={onClose} className="flex size-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20" aria-label="إغلاق العرض"><X className="size-5" /></button>
      </header>
      <main className="relative mx-auto w-full max-w-6xl flex-1 overflow-y-auto px-4 py-4 sm:px-10 sm:py-6">
        <div key={slides[i].key} className="h-full animate-[sehat-slide_.45s_cubic-bezier(.2,.8,.2,1)_both]">{slides[i].render()}</div>
      </main>
      <footer className="relative flex items-center gap-3 px-4 pb-4 sm:px-8 sm:pb-6">
        <button onClick={() => go(-1)} disabled={i === 0} className="flex size-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30" aria-label="السابق"><ChevronRight className="size-5" /></button>
        <div className="flex flex-1 justify-center gap-1.5">
          {slides.map((s, k) => <button key={s.key} onClick={() => setI(k)} aria-label={`الشريحة ${k + 1}`} className={`h-1.5 rounded-full transition-all ${k === i ? "w-8 bg-white" : "w-3 bg-white/25 hover:bg-white/50"}`} />)}
        </div>
        <button onClick={() => go(1)} disabled={i === slides.length - 1} className="flex size-11 items-center justify-center rounded-full bg-white text-slate-900 hover:bg-slate-200 disabled:opacity-30" aria-label="التالي"><ChevronLeft className="size-5" /></button>
      </footer>
      <style>{`@keyframes sehat-slide { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: none; } }`}</style>
    </div>
  );
}

export function PresentButton({ onClick }: { onClick: () => void }) {
  return <button className="btn btn-primary" onClick={onClick}><Maximize2 className="size-4" aria-hidden /> وضع العرض</button>;
}
