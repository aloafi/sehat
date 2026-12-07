/**
 * Colour maths for the token system (ADR-0011). Pure TypeScript, no runtime dependency:
 * OKLCH → sRGB (with chroma reduction into the sRGB gamut), hex, WCAG 2.x contrast and APCA-W3 0.0.98G Lc.
 * Cross-checked against `culori` (dev dependency) in styles/tokens.test.ts.
 */

export type Oklch = { l: number; c: number; h: number; alpha?: number };
export type Rgb = { r: number; g: number; b: number }; // gamma-encoded sRGB, 0..1

/** Parses "oklch(L C H)" or "oklch(L C H / A)". */
export function parseOklch(s: string): Oklch {
  const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(s.trim());
  if (!m) throw new Error(`not an oklch() colour: ${s}`);
  return { l: +m[1], c: +m[2], h: +m[3], alpha: m[4] === undefined ? 1 : +m[4] };
}

export function oklch(l: number, c: number, h: number, alpha = 1): string {
  const r = (x: number, d: number) => +x.toFixed(d);
  return alpha === 1 ? `oklch(${r(l, 4)} ${r(c, 4)} ${r(h, 1)})` : `oklch(${r(l, 4)} ${r(c, 4)} ${r(h, 1)} / ${alpha})`;
}

function linearRgb({ l, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3, M = m_ ** 3, S = s_ ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}
const encode = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
const EPS = 1e-6;
const inside = (v: number[]) => v.every((x) => x >= -EPS && x <= 1 + EPS);

export function inSrgb(col: Oklch): boolean {
  return inside(linearRgb(col));
}

/** Into sRGB: keeps L and hue, reduces chroma by bisection when needed (same policy as culori's clampChroma). */
export function toGamut(col: Oklch): Oklch {
  if (inSrgb(col)) return col;
  let lo = 0, hi = col.c;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inSrgb({ ...col, c: mid })) lo = mid; else hi = mid; }
  return { ...col, c: lo };
}

export function toRgb(col: Oklch): Rgb {
  const [r, g, b] = linearRgb(toGamut(col)).map((x) => Math.min(1, Math.max(0, encode(Math.min(1, Math.max(0, x))))));
  return { r, g, b };
}

export function hex(col: Oklch | string): string {
  const { r, g, b } = toRgb(typeof col === "string" ? parseOklch(col) : col);
  return "#" + [r, g, b].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}

/** Composites a translucent colour over an opaque background (both in sRGB). */
export function over(fg: Oklch, bg: Oklch): Rgb {
  const f = toRgb(fg), b = toRgb(bg), a = fg.alpha ?? 1;
  return { r: f.r * a + b.r * (1 - a), g: f.g * a + b.g * (1 - a), b: f.b * a + b.b * (1 - a) };
}

const asRgb = (x: Oklch | Rgb): Rgb => ("r" in x ? x : toRgb(x));
const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));

export function luminance(x: Oklch | Rgb): number {
  const { r, g, b } = asRgb(x);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2.x contrast ratio (1..21). */
export function wcag(a: Oklch | Rgb, b: Oklch | Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** APCA-W3 0.0.98G-4g lightness contrast Lc (text on background); negative = light text on dark. */
export function apca(text: Oklch | Rgb, bg: Oklch | Rgb): number {
  const y = (x: Oklch | Rgb) => {
    const { r, g, b } = asRgb(x);
    let Y = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
    if (Y < 0.022) Y += Math.pow(0.022 - Y, 1.414);
    return Y;
  };
  const Yt = y(text), Yb = y(bg);
  if (Math.abs(Yb - Yt) < 0.0005) return 0;
  let o: number;
  if (Yb > Yt) { const S = (Yb ** 0.56 - Yt ** 0.57) * 1.14; o = S < 0.1 ? 0 : S - 0.027; }
  else { const S = (Yb ** 0.65 - Yt ** 0.62) * 1.14; o = S > -0.1 ? 0 : S + 0.027; }
  return o * 100;
}
