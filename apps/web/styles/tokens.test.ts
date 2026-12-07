/**
 * Visual comfort rules (V5 §2.5, ADR-0011) for every brand option × mode, plus a cross-check of styles/color.ts
 * against culori. Fails CI when a token breaks a rule.
 */
import { describe, expect, it } from "vitest";
import { clampChroma, differenceEuclidean, filterDeficiencyDeuter, filterDeficiencyProt, filterDeficiencyTrit, formatHex, inGamut, parse, wcagContrast } from "culori";
import { hex, over, parseOklch, wcag } from "./color";
import { BRANDS, CATEGORICAL_HUES, RULES, STATUSES, SURFACES, TEXTS, theme, type Mode, type TokenName } from "./tokens";

const MODES: Mode[] = ["light", "dark"];
const P = (s: string) => parseOklch(s);
const dE = differenceEuclidean("oklab");
const CVD = [(x: unknown) => x, filterDeficiencyDeuter(1), filterDeficiencyProt(1), filterDeficiencyTrit(1)];
const worstDE = (a: string, b: string) => Math.min(...CVD.map((f) => dE(f(parse(a)!) as never, f(parse(b)!) as never)));
const srgb = inGamut("rgb");

for (const brand of BRANDS) {
  for (const mode of MODES) {
    const t = theme(brand.id, mode);
    describe(`${brand.id} · ${mode}`, () => {
      it("matches culori (hex within one step per channel)", () => {
        for (const [k, v] of Object.entries(t)) {
          const ours = hex(v), ref = formatHex(clampChroma(parse(v)!, "oklch"))!;
          const diff = [1, 3, 5].map((i) => Math.abs(parseInt(ours.slice(i, i + 2), 16) - parseInt(ref.slice(i, i + 2), 16)));
          expect(Math.max(...diff), `${k} ${ours} vs ${ref}`).toBeLessThanOrEqual(1);
        }
      });

      it("every token is inside sRGB", () => {
        for (const [k, v] of Object.entries(t)) expect(srgb(parse(v)!), k).toBe(true);
      });

      it("text contrast on every surface", () => {
        for (const s of SURFACES) {
          const p = wcag(P(t["text/primary"]), P(t[s]));
          expect(p, `primary on ${s}`).toBeGreaterThanOrEqual(RULES.primaryRange[0]);
          expect(p, `primary on ${s}`).toBeLessThanOrEqual(RULES.primaryRange[1]);
          for (const x of TEXTS.slice(1)) expect(wcag(P(t[x]), P(t[s])), `${x} on ${s}`).toBeGreaterThanOrEqual(RULES.textMin);
        }
      });

      it("agrees with culori on contrast", () => {
        expect(wcag(P(t["text/primary"]), P(t["bg/base"]))).toBeCloseTo(wcagContrast(t["text/primary"], t["bg/base"]), 1);
      });

      it("accent: visible on every surface, readable as a button", () => {
        for (const s of SURFACES) expect(wcag(P(t.accent), P(t[s])), `accent on ${s}`).toBeGreaterThanOrEqual(RULES.graphicMin);
        expect(wcag(P(t["accent/on"]), P(t.accent))).toBeGreaterThanOrEqual(RULES.textMin);
        expect(wcag(P(t["text/primary"]), P(t["accent/soft"]))).toBeGreaterThanOrEqual(RULES.textMin);
      });

      it("status colours: graphic on every surface, text on base and panel", () => {
        for (const k of STATUSES) {
          for (const s of SURFACES) expect(wcag(P(t[k]), P(t[s])), `${k} on ${s}`).toBeGreaterThanOrEqual(RULES.graphicMin);
          for (const s of ["bg/base", "bg/panel"] as const) expect(wcag(P(t[k]), P(t[s])), `${k} text on ${s}`).toBeGreaterThanOrEqual(RULES.textMin);
        }
      });

      it("grid lines stay faint, borders stay subtle", () => {
        for (const s of ["bg/base", "bg/panel"] as const) expect(wcag(P(t["grid/line"]), P(t[s])), `grid on ${s}`).toBeLessThanOrEqual(RULES.gridMax);
        expect(wcag(over(P(t["border/subtle"]), P(t["bg/panel"])), P(t["bg/panel"]))).toBeLessThanOrEqual(RULES.gridMax);
      });

      if (mode === "dark") {
        it("no colour glows on dark (C ≤ 0.14)", () => {
          for (const [k, v] of Object.entries(t)) expect(P(v).c, k).toBeLessThanOrEqual(RULES.darkChromaMax);
        });
      }

      it("categorical: visible on panels, neighbours separable under colour-blindness simulation", () => {
        for (let i = 1; i <= CATEGORICAL_HUES.length; i++) {
          const k = `cat/${i}` as TokenName;
          expect(wcag(P(t[k]), P(t["bg/panel"])), k).toBeGreaterThanOrEqual(RULES.graphicMin);
          if (i < CATEGORICAL_HUES.length) {
            const next = `cat/${i + 1}` as TokenName;
            expect(worstDE(t[k], t[next]), `${k}→${next}`).toBeGreaterThanOrEqual(RULES.cvdMinDeltaE);
          }
        }
      });
    });
  }
}
