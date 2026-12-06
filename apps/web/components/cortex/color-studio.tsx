"use client";

import { useRef } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import type { ColorSpec, ColorZone, Direction } from "@/lib/types";
import { CB_SAFE, SEMANTIC, contrast, defaultZones, isHex, normalizeZones } from "@/lib/cortex/color";
import { DIRECTION_LABEL } from "@/lib/cortex/semantic";
import { PALETTE } from "../chart";

const PRESETS = [...PALETTE.slice(0, 8), SEMANTIC.good, SEMANTIC.warn, SEMANTIC.bad];

export function ColorStudio({
  spec, min, max, target, direction, onChange, onScale,
}: {
  spec: ColorSpec | undefined; min: number; max: number; target?: number; direction: Direction;
  onChange: (c: ColorSpec, scale?: { direction?: Direction; target?: number }) => void; onScale?: (s: { min?: number; max?: number; target?: number; direction?: Direction }) => void;
}) {
  const mode = spec?.mode ?? "auto";
  const zones = spec?.zones ?? [];
  const bar = useRef<HTMLDivElement>(null);
  const span = max - min || 1;
  const pct = (x: number) => `${((Math.min(Math.max(x, min), max) - min) / span) * 100}%`;

  const setZones = (z: ColorZone[]) => onChange({ mode: "zones", zones: normalizeZones(z, min, max) });
  const reset = () => onChange({ mode: "zones", zones: defaultZones(direction, min, max, target) });
  /** One tap: say which way is good, get green / yellow / red zones you can then drag. */
  const pickDir = (d: Direction) => {
    const t = d === "target" && target === undefined ? Math.round(((min + max) / 2) * 100) / 100 : target;
    onChange({ mode: "zones", zones: defaultZones(d, min, max, t) }, { direction: d, ...(t !== target ? { target: t } : {}) });
  };

  function drag(i: number, e: React.PointerEvent) {
    e.preventDefault();
    const el = bar.current;
    if (!el) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (r.right - ev.clientX) / r.width)); // RTL: min on the right
      const lo = i === 0 ? min : zones[i - 1].to, hi = zones[i + 1].to;
      const val = Math.round(Math.min(hi - span * 0.01, Math.max(lo + span * 0.01, min + frac * span)) * 10) / 10;
      setZones(zones.map((z, k) => (k === i ? { ...z, to: val } : z)));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  function key(i: number, e: React.KeyboardEvent) {
    const step = span / 100;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const d = e.key === "ArrowLeft" ? step : -step;
    const lo = i === 0 ? min : zones[i - 1].to, hi = zones[i + 1].to;
    setZones(zones.map((z, k) => (k === i ? { ...z, to: Math.round(Math.min(hi - step, Math.max(lo + step, z.to + d)) * 10) / 10 } : z)));
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex rounded-full bg-surface-2 p-1" role="radiogroup" aria-label="طريقة التلوين">
        {([["auto", "تلقائي"], ["single", "لون واحد"], ["zones", "مناطق أداء"]] as const).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={mode === k} onClick={() => (k === "zones" ? (zones.length ? onChange({ mode: "zones", zones }) : reset()) : onChange({ mode: k, color: spec?.color ?? PALETTE[0] }))}
            className={`min-h-9 flex-1 rounded-full ${mode === k ? "bg-surface-1 font-medium shadow-sm" : "text-muted"}`}>{l}</button>
        ))}
      </div>

      {onScale && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs">الحد الأدنى<input className="field num min-h-9" type="number" value={min} onChange={(e) => onScale({ min: Number(e.target.value) })} /></label>
          <label className="flex flex-col gap-1 text-xs">الحد الأقصى<input className="field num min-h-9" type="number" value={max} onChange={(e) => onScale({ max: Number(e.target.value) })} /></label>
          <label className="flex flex-col gap-1 text-xs">المستهدف<input className="field num min-h-9" type="number" value={target ?? ""} onChange={(e) => onScale({ target: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
          <label className="flex flex-col gap-1 text-xs">الاتجاه
            <select className="field min-h-9" value={direction} onChange={(e) => onScale({ direction: e.target.value as Direction })}>
              {Object.entries(DIRECTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      )}

      {mode === "single" && (
        <div className="flex flex-wrap items-center gap-2">
          <input type="color" value={spec?.color ?? PALETTE[0]} onChange={(e) => onChange({ mode: "single", color: e.target.value })} className="size-10 cursor-pointer rounded-lg border border-outline" aria-label="اختيار اللون" />
          <HexInput value={spec?.color ?? PALETTE[0]} onChange={(c) => onChange({ mode: "single", color: c })} />
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((c) => <button key={c} onClick={() => onChange({ mode: "single", color: c })} aria-label={c} className="size-7 rounded-full border-2 border-surface-1 shadow-sm" style={{ background: c }} />)}
          </div>
        </div>
      )}

      {mode === "zones" && (
        <>
          <div className="rounded-2xl bg-surface-2 p-3">
            <p className="mb-2 text-xs font-medium">ما الأفضل لهذا المؤشر؟ <span className="font-normal text-muted">(يحدد مكان الأخضر والأصفر والأحمر)</span></p>
            <div className="grid grid-cols-3 gap-1.5">
              {([["higher", "الأعلى أفضل", [SEMANTIC.bad, SEMANTIC.warn, SEMANTIC.good]], ["lower", "الأقل أفضل", [SEMANTIC.good, SEMANTIC.warn, SEMANTIC.bad]], ["target", "الأقرب للمستهدف", [SEMANTIC.bad, SEMANTIC.good, SEMANTIC.bad]]] as const).map(([d, l, cs]) => (
                <button key={d} onClick={() => pickDir(d)} aria-pressed={direction === d}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 text-xs ${direction === d ? "border-primary bg-primary-container/50 font-medium" : "border-outline bg-surface-1"}`}>
                  <span className="flex h-2.5 w-full overflow-hidden rounded-full" dir="rtl">{cs.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {!zones.length && <p className="text-xs text-muted">اختاري الاتجاه أعلاه لتظهر مناطق الألوان، ثم اسحبي الحدود لضبطها.</p>}
          {zones.length > 0 && <div className="px-2 pt-6 pb-7">
            <div ref={bar} className="relative h-4 rounded-full" style={{ background: "var(--surface-2)" }}>
              {zones.map((z, i) => {
                const from = i === 0 ? min : zones[i - 1].to;
                return <span key={i} className="absolute inset-y-0" style={{ insetInlineStart: pct(from), width: `calc(${pct(z.to)} - ${pct(from)})`, background: z.color, borderRadius: i === 0 ? "0 999px 999px 0" : i === zones.length - 1 ? "999px 0 0 999px" : 0 }} />;
              })}
              {target !== undefined && <span className="absolute -inset-y-1.5 w-0.5 bg-ink" style={{ insetInlineStart: pct(target) }} title={`المستهدف ${target}`} />}
              {zones.slice(0, -1).map((z, i) => (
                <button key={i} role="slider" aria-label={`حد المنطقة ${i + 1}`} aria-valuemin={min} aria-valuemax={max} aria-valuenow={z.to} tabIndex={0}
                  onPointerDown={(e) => drag(i, e)} onKeyDown={(e) => key(i, e)}
                  className="absolute top-1/2 size-6 -translate-y-1/2 translate-x-1/2 cursor-ew-resize touch-none rounded-full border-2 border-surface-1 bg-ink shadow-md focus-visible:ring-2"
                  style={{ insetInlineStart: pct(z.to) }}>
                  <span className="num pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 text-[0.7rem] whitespace-nowrap text-ink">{z.to}</span>
                </button>
              ))}
              <span className="num absolute -bottom-6 text-[0.7rem] text-muted" style={{ insetInlineStart: 0 }}>{min}</span>
              <span className="num absolute -bottom-6 text-[0.7rem] text-muted" style={{ insetInlineEnd: 0 }}>{max}</span>
            </div>
          </div>}
          <ul className="flex flex-col gap-1.5">
            {zones.map((z, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-2">
                <input type="color" value={z.color} onChange={(e) => setZones(zones.map((x, k) => (k === i ? { ...x, color: e.target.value } : x)))} className="size-8 cursor-pointer rounded-md border border-outline" aria-label={`لون المنطقة ${i + 1}`} />
                <HexInput value={z.color} onChange={(c) => setZones(zones.map((x, k) => (k === i ? { ...x, color: c } : x)))} />
                <input value={z.label ?? ""} onChange={(e) => setZones(zones.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} placeholder="التسمية" className="field min-h-8 w-24 flex-1 py-1 text-xs" aria-label="تسمية المنطقة" />
                <span className="num text-xs text-muted">{i === 0 ? min : zones[i - 1].to}–{z.to}</span>
                {contrast(z.color, "#ffffff") < 1.6 && contrast(z.color, "#1f1f1f") < 4 && <span className="chip bg-warn-bg text-warn text-[0.65rem]">تباين منخفض</span>}
                {zones.length > 2 && <button onClick={() => setZones(zones.filter((_, k) => k !== i).map((x, k, a) => (k === a.length - 1 ? { ...x, to: max } : x)))} aria-label="حذف المنطقة" className="rounded-full p-1 text-muted hover:text-bad"><Trash2 className="size-3.5" /></button>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-outline min-h-9 text-xs" disabled={zones.length >= 7} onClick={() => {
              const last = zones[zones.length - 1], from = zones.length > 1 ? zones[zones.length - 2].to : min;
              setZones([...zones.slice(0, -1), { ...last, to: Math.round(((from + max) / 2) * 10) / 10 }, { to: max, color: PALETTE[zones.length % PALETTE.length], label: "" }]);
            }}><Plus className="size-3.5" aria-hidden /> منطقة</button>
            <button className="btn btn-outline min-h-9 text-xs" onClick={reset}><RotateCcw className="size-3.5" aria-hidden /> الافتراضي حسب الاتجاه</button>
            <button className="btn btn-outline min-h-9 text-xs" onClick={() => setZones(zones.map((z) => ({ ...z, color: z.color === SEMANTIC.good ? CB_SAFE.good : z.color === SEMANTIC.warn ? CB_SAFE.warn : z.color === SEMANTIC.bad ? CB_SAFE.bad : z.color })))}>ألوان آمنة لعمى الألوان</button>
          </div>
          <p className="text-xs text-muted">الحالة تُكتب نصاً بجانب اللون دائماً، فلا يعتمد الفهم على اللون وحده.</p>
        </>
      )}
    </div>
  );
}

function HexInput({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <input dir="ltr" defaultValue={value} key={value} maxLength={7} aria-label="رمز اللون HEX"
      onBlur={(e) => isHex(e.target.value) && onChange(e.target.value.trim())}
      onKeyDown={(e) => { if (e.key === "Enter") { const t = e.currentTarget.value; if (isHex(t)) onChange(t.trim()); } }}
      className="field num min-h-8 w-24 py-1 text-xs uppercase" />
  );
}
