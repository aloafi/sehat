/** Colour intelligence: semantic zones driven by metric direction, contrast checks. Deterministic. */
import type { ColorZone, Direction } from "../types";

export const SEMANTIC = { good: "#168A75", warn: "#E5B83B", bad: "#D94B4B", neutral: "#5F6368" };
export const SEMANTIC_LABEL = { good: "جيد", warn: "تحذير", bad: "حرج" };

/** Colour-blind-safe alternative (Okabe–Ito based). */
export const CB_SAFE = { good: "#009E73", warn: "#E69F00", bad: "#D55E00" };

/**
 * Default zones. Returns [] when the direction is not known — we never paint red/green without a direction.
 * Zones are ordered by upper bound `to`; the last zone ends at max.
 */
export function defaultZones(direction: Direction, min: number, max: number, target?: number): ColorZone[] {
  const span = max - min || 1;
  const at = (f: number) => round(min + span * f);
  if (direction === "higher") {
    const t = target ?? at(0.8);
    return [
      { to: round(Math.min(t * 0.9, max)), color: SEMANTIC.bad, label: SEMANTIC_LABEL.bad },
      { to: round(Math.min(t, max)), color: SEMANTIC.warn, label: SEMANTIC_LABEL.warn },
      { to: max, color: SEMANTIC.good, label: SEMANTIC_LABEL.good },
    ].filter(uniqueTo);
  }
  if (direction === "lower") {
    const t = target ?? at(0.4);
    return [
      { to: round(Math.max(Math.min(t, max), min)), color: SEMANTIC.good, label: SEMANTIC_LABEL.good },
      { to: round(Math.max(Math.min(t * 1.1, max), min)), color: SEMANTIC.warn, label: SEMANTIC_LABEL.warn },
      { to: max, color: SEMANTIC.bad, label: SEMANTIC_LABEL.bad },
    ].filter(uniqueTo);
  }
  if (direction === "target" && target !== undefined) {
    const d1 = Math.abs(target) * 0.05 || span * 0.05, d2 = Math.abs(target) * 0.15 || span * 0.15;
    return [
      { to: round(target - d2), color: SEMANTIC.bad, label: SEMANTIC_LABEL.bad },
      { to: round(target - d1), color: SEMANTIC.warn, label: SEMANTIC_LABEL.warn },
      { to: round(target + d1), color: SEMANTIC.good, label: SEMANTIC_LABEL.good },
      { to: round(target + d2), color: SEMANTIC.warn, label: SEMANTIC_LABEL.warn },
      { to: max, color: SEMANTIC.bad, label: SEMANTIC_LABEL.bad },
    ].filter((z) => z.to > min).filter(uniqueTo);
  }
  return [];
}

function uniqueTo(z: ColorZone, i: number, a: ColorZone[]) {
  return i === a.length - 1 || z.to < a[i + 1].to;
}
function round(x: number) {
  return Math.round(x * 100) / 100;
}

/** Zone for a value. Values above the last bound fall in the last zone; below min, the first. */
export function zoneOf(value: number, zones: ColorZone[]): ColorZone | undefined {
  if (!zones.length || !Number.isFinite(value)) return undefined;
  return zones.find((z) => value <= z.to) ?? zones[zones.length - 1];
}

/** Keep zones sorted, inside [min,max], last zone pinned to max. */
export function normalizeZones(zones: ColorZone[], min: number, max: number): ColorZone[] {
  const z = [...zones].sort((a, b) => a.to - b.to).map((x) => ({ ...x, to: Math.min(Math.max(x.to, min), max) }));
  if (z.length) z[z.length - 1] = { ...z[z.length - 1], to: max };
  return z.filter(uniqueTo);
}

export function isHex(s: string) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());
}
function lum(hex: string) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio between two hex colours. */
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** Readable text colour on top of a fill. */
export function textOn(fill: string) {
  return contrast(fill, "#ffffff") >= contrast(fill, "#1f1f1f") ? "#ffffff" : "#1f1f1f";
}
