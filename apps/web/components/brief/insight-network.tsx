"use client";

/**
 * «الشبكة العصبية للاستنتاجات»: the dataset in the centre, its columns on the inner ring and the
 * findings on the outer ring. Edges show which columns each conclusion was computed from; signal
 * flows outward. Node size = impact, colour = meaning (favourable / needs attention / risk).
 */
import { useMemo, useState } from "react";
import type { Brief, Finding, Tone } from "@/lib/cortex/findings";

const TONE: Record<Tone, string> = { good: "#22c55e", bad: "#ef4444", warn: "#f59e0b", neutral: "#60a5fa" };
const ROLE: Record<string, string> = { measure: "#a78bfa", dimension: "#2dd4bf", time: "#38bdf8", status: "#f472b6" };
const ROLE_AR: Record<string, string> = { measure: "مقياس", dimension: "بُعد", time: "زمن", status: "حالة" };

const S = 640, C = S / 2;

export function InsightNetwork({ brief, titles, onSelect, active }: { brief: Brief; titles?: Record<string, string>; onSelect?: (id: string) => void; active?: string | null }) {
  const [hover, setHover] = useState<string | null>(null);
  const focus = hover ?? active ?? null;

  const g = useMemo(() => {
    const cols = brief.columns;
    const ins = brief.insights;
    const r1 = 128, r2 = 250;
    const colPos = new Map(cols.map((c, i) => {
      const a = -Math.PI / 2 + (i / Math.max(1, cols.length)) * Math.PI * 2 + 0.3;
      return [c.name, { x: C + r1 * Math.cos(a), y: C + r1 * Math.sin(a), a, ...c }];
    }));
    const insPos = ins.map((f, i) => {
      const a = -Math.PI / 2 + (i / Math.max(1, ins.length)) * Math.PI * 2;
      return { f, i, x: C + r2 * Math.cos(a), y: C + r2 * Math.sin(a), a, r: 11 + (f.impact / 100) * 15 };
    });
    const edges = insPos.flatMap((n) => n.f.uses.filter((u) => colPos.has(u)).map((u) => ({ from: colPos.get(u)!, to: n, id: n.f.id, col: u })));
    return { colPos: [...colPos.values()], insPos, edges };
  }, [brief]);

  const focused: Finding | undefined = brief.insights.find((f) => f.id === focus);
  const focusCols = new Set(focused?.uses ?? []);

  return (
    <div className="relative">
      <style>{`
        @keyframes sehat-flow { to { stroke-dashoffset: -24; } }
        @keyframes sehat-pulse { 0%,100% { opacity: .55; transform: scale(1); } 50% { opacity: .15; transform: scale(1.35); } }
        @keyframes sehat-in { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: scale(1); } }
        .sehat-flow { stroke-dasharray: 4 8; animation: sehat-flow 1.4s linear infinite; }
        .sehat-pulse { transform-box: fill-box; transform-origin: center; animation: sehat-pulse 2.6s ease-in-out infinite; }
        .sehat-node { transform-box: fill-box; transform-origin: center; animation: sehat-in .7s cubic-bezier(.2,.9,.3,1.2) both; }
        @media (prefers-reduced-motion: reduce) { .sehat-flow, .sehat-pulse, .sehat-node { animation: none; } }
      `}</style>
      <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto h-auto w-full max-w-[560px]" role="img" aria-label="شبكة الاستنتاجات: البيانات في المركز، والأعمدة في الحلقة الداخلية، والاستنتاجات في الحلقة الخارجية">
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#93c5fd" /><stop offset="60%" stopColor="#3b6cf6" /><stop offset="100%" stopColor="#1e3a8a" />
          </radialGradient>
          <radialGradient id="halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3b6cf6" stopOpacity=".35" /><stop offset="100%" stopColor="#3b6cf6" stopOpacity="0" />
          </radialGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>

        {[128, 250].map((r) => <circle key={r} cx={C} cy={C} r={r} fill="none" stroke="rgba(148,163,184,.14)" strokeDasharray="2 6" />)}
        <circle cx={C} cy={C} r={110} fill="url(#halo)" />

        {/* core → columns */}
        {g.colPos.map((c) => (
          <line key={c.name} x1={C} y1={C} x2={c.x} y2={c.y} stroke={ROLE[c.role]} strokeOpacity={focus ? (focusCols.has(c.name) ? 0.9 : 0.12) : 0.45} strokeWidth={1.5} className="sehat-flow" />
        ))}
        {/* columns → findings */}
        {g.edges.map((e, k) => {
          const on = !focus || e.id === focus;
          const mx = (e.from.x + e.to.x) / 2 + (C - (e.from.x + e.to.x) / 2) * 0.25, my = (e.from.y + e.to.y) / 2 + (C - (e.from.y + e.to.y) / 2) * 0.25;
          return <path key={k} d={`M${e.from.x},${e.from.y} Q${mx},${my} ${e.to.x},${e.to.y}`} fill="none" stroke={TONE[e.to.f.tone]} strokeOpacity={on ? 0.75 : 0.07} strokeWidth={on && focus ? 2.4 : 1.3} className="sehat-flow transition-[stroke-opacity] duration-300" />;
        })}

        {/* core */}
        <circle cx={C} cy={C} r={46} fill="url(#core)" filter="url(#glow)" />
        <circle cx={C} cy={C} r={54} fill="none" stroke="#3b6cf6" strokeOpacity=".5" className="sehat-pulse" />
        <text x={C} y={C - 4} textAnchor="middle" fill="#fff" fontSize="13" fontWeight="700">{brief.rows.toLocaleString("en-US")}</text>
        <text x={C} y={C + 13} textAnchor="middle" fill="rgba(255,255,255,.8)" fontSize="10">سجل</text>

        {/* columns */}
        {g.colPos.map((c, i) => {
          const dim = focus && !focusCols.has(c.name);
          const lx = C + (c.x - C) * 0.72, ly = C + (c.y - C) * 0.72;
          return (
            <g key={c.name} opacity={dim ? 0.3 : 1} className="transition-opacity duration-300">
              <circle cx={c.x} cy={c.y} r={9} fill={ROLE[c.role]} className="sehat-node" style={{ animationDelay: `${0.15 + i * 0.05}s` }}><title>{`${ROLE_AR[c.role]}: ${c.name}`}</title></circle>
              <text x={lx} y={ly + 4} textAnchor="middle" fill="rgba(226,232,240,.92)" fontSize="11" style={{ paintOrder: "stroke" }} stroke="rgba(2,6,23,.75)" strokeWidth={3}>{c.name.length > 14 ? c.name.slice(0, 13) + "…" : c.name}</text>
            </g>
          );
        })}

        {/* findings */}
        {g.insPos.map((n) => {
          const on = !focus || n.f.id === focus;
          return (
            <g key={n.f.id} opacity={on ? 1 : 0.35} className="cursor-pointer transition-opacity duration-300" role="button" tabIndex={0} aria-label={`الاستنتاج ${n.i + 1}: ${titles?.[n.f.id] ?? n.f.title}`}
              onMouseEnter={() => setHover(n.f.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(n.f.id)} onBlur={() => setHover(null)}
              onClick={() => onSelect?.(n.f.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(n.f.id); } }}>
              <circle cx={n.x} cy={n.y} r={n.r + 7} fill={TONE[n.f.tone]} opacity={0.18} className="sehat-pulse" style={{ animationDelay: `${n.i * 0.3}s` }} />
              <circle cx={n.x} cy={n.y} r={n.r} fill={TONE[n.f.tone]} filter="url(#glow)" className="sehat-node" style={{ animationDelay: `${0.35 + n.i * 0.07}s` }} />
              <text x={n.x} y={n.y + 5} textAnchor="middle" fill="#0b1220" fontSize="14" fontWeight="800">{n.i + 1}</text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 min-h-[3.5rem] rounded-xl bg-white/5 px-4 py-2.5 text-center text-sm text-slate-200" aria-live="polite">
        {focused ? (
          <><span className="me-2 inline-block size-2.5 rounded-full align-middle" style={{ background: TONE[focused.tone] }} />{titles?.[focused.id] ?? focused.title}</>
        ) : (
          <span className="text-slate-400">مرّري أو اضغطي على أي عقدة لرؤية الاستنتاج والأعمدة التي بُني عليها</span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
        {(["good", "warn", "bad", "neutral"] as Tone[]).map((t) => <span key={t} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: TONE[t] }} />{{ good: "إيجابي", warn: "يستحق الانتباه", bad: "خطر", neutral: "معلومة" }[t]}</span>)}
        <span className="text-slate-600">|</span>
        {Object.entries(ROLE_AR).map(([k, v]) => <span key={k} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: ROLE[k] }} />{v}</span>)}
      </div>
    </div>
  );
}
