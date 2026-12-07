/**
 * Design tokens — the single source of colour (ADR-0011, V5 part 2). Values are OKLCH; hex fallbacks and the ECharts
 * theme are derived from here. Every value is checked by styles/tokens.test.ts against the visual-comfort rules.
 *
 * Three brand options (DEC-10) share one system: they differ only in the accent hue and the hue of the neutral tint.
 * Status and categorical colours are the same in all options, so meaning never changes with the brand.
 */
import { oklch, toGamut } from "./color";

/** An OKLCH value whose chroma is reduced to the sRGB edge if needed, so the stored value is the one shown. */
function fit(l: number, c: number, h: number) {
  const g = toGamut({ l, c, h });
  return oklch(l, Math.floor(g.c * 1000) / 1000, h);
}

export type Mode = "light" | "dark";
export type BrandId = "navy" | "teal" | "indigo";

export const BRANDS: { id: BrandId; accentHue: number; neutralHue: number }[] = [
  { id: "navy", accentHue: 250, neutralHue: 255 },
  { id: "teal", accentHue: 200, neutralHue: 220 },
  { id: "indigo", accentHue: 285, neutralHue: 275 },
];

/** Categorical hues in the order that maximises the colour-blind distance between neighbours (ADR-0011). */
export const CATEGORICAL_HUES = [250, 85, 195, 55, 280, 20, 320, 150] as const;

export const SURFACES = ["bg/base", "bg/panel", "bg/panel-raised"] as const;
export const TEXTS = ["text/primary", "text/secondary", "text/muted"] as const;
export const STATUSES = ["status/positive", "status/positive-strong", "status/warning", "status/alert", "status/critical", "status/neutral"] as const;

export type TokenName =
  | (typeof SURFACES)[number] | (typeof TEXTS)[number] | (typeof STATUSES)[number]
  | "border/subtle" | "grid/line" | "accent" | "accent/on" | "accent/soft"
  | `cat/${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;

export type Theme = Record<TokenName, string>;

export function theme(brand: BrandId, mode: Mode): Theme {
  const b = BRANDS.find((x) => x.id === brand)!;
  const n = b.neutralHue, a = b.accentHue;
  if (mode === "dark") {
    return {
      "bg/base": oklch(0.19, 0.025, n),
      "bg/panel": oklch(0.225, 0.028, n),
      "bg/panel-raised": oklch(0.26, 0.03, n),
      "border/subtle": oklch(0.32, 0.03, n, 0.6),
      "text/primary": oklch(0.92, 0.01, n),
      "text/secondary": oklch(0.74, 0.02, n),
      "text/muted": oklch(0.635, 0.02, n), // V5: 0.60 — raised to pass 4.5:1 on panel-raised (ADR-0011)
      "grid/line": oklch(0.28, 0.02, n),
      accent: fit(0.74, 0.12, a),
      "accent/on": oklch(0.19, 0.025, n),
      "accent/soft": fit(0.3, 0.06, a),
      "status/positive": oklch(0.72, 0.12, 155),
      "status/positive-strong": oklch(0.6, 0.1, 160),
      "status/warning": oklch(0.82, 0.12, 85),
      "status/alert": oklch(0.72, 0.13, 55),
      "status/critical": oklch(0.64, 0.14, 25),
      "status/neutral": oklch(0.635, 0.02, n),
      ...categorical(0.72, 0.1),
    };
  }
  return {
    "bg/base": oklch(0.985, 0.003, n),
    "bg/panel": oklch(1, 0, n),
    "bg/panel-raised": oklch(0.965, 0.005, n),
    "border/subtle": oklch(0.88, 0.01, n, 0.8),
    "text/primary": oklch(0.275, 0.02, n), // V5: 0.22 — over the 15:1 ceiling on white (ADR-0011)
    "text/secondary": oklch(0.42, 0.02, n),
    "text/muted": oklch(0.52, 0.02, n),
    "grid/line": oklch(0.93, 0.005, n),
    accent: fit(0.5, 0.14, a),
    "accent/on": oklch(1, 0, n),
    "accent/soft": fit(0.95, 0.03, a),
    "status/positive": oklch(0.54, 0.11, 155),
    "status/positive-strong": oklch(0.45, 0.09, 160),
    "status/warning": oklch(0.56, 0.115, 75),
    "status/alert": oklch(0.57, 0.15, 50),
    "status/critical": oklch(0.575, 0.16, 25),
    "status/neutral": oklch(0.52, 0.02, n),
    ...categorical(0.6, 0.12),
  };
}

function categorical(l: number, c: number) {
  return Object.fromEntries(CATEGORICAL_HUES.map((h, i) => [`cat/${i + 1}`, fit(l, c, h)])) as Record<`cat/${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`, string>;
}

/** Typography and spacing per display (V5 §2.3). «مركز القيادة» uses the dark palette at reading distance. */
export const TYPE = {
  standard: { base: 14, kpi: 30, kpiWeightDark: 600, kpiWeightLight: 700 },
  command: { base: 15, kpi: 36, kpiWeightDark: 600, kpiWeightLight: 700 },
  cardPadding: 16,
  titleGap: 12,
  proseMaxChars: 60,
} as const;

/** Comfort rules, shared by the tests and the preview page. */
export const RULES = {
  textMin: 4.5,
  graphicMin: 3,
  primaryRange: [11, 15] as const,
  darkChromaMax: 0.14,
  gridMax: 1.5,
  cvdMinDeltaE: 0.08,
  maxCategoricalPerWidget: 5,
} as const;
