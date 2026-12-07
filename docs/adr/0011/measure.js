// Visual Comfort System — measurement of the V5 starting tokens.
// Usage: node check.js > out.json
const c = require("culori") // npm i culori@4 (dev only);
const rgb = c.converter("rgb");
const oklab = c.converter("oklab");
const P = (s) => c.parse(s);

// --- APCA-W3 0.0.98G-4g (simplified constants, sRGB) ---
function apcaY(col) {
  const { r, g, b } = c.clampRgb(rgb(col));
  let Y = 0.2126729 * Math.pow(r, 2.4) + 0.7151522 * Math.pow(g, 2.4) + 0.072175 * Math.pow(b, 2.4);
  if (Y < 0.022) Y += Math.pow(0.022 - Y, 1.414);
  return Y;
}
function apca(txt, bg) {
  const Yt = apcaY(txt), Yb = apcaY(bg);
  if (Math.abs(Yb - Yt) < 0.0005) return 0;
  let o;
  if (Yb > Yt) { const S = (Math.pow(Yb, 0.56) - Math.pow(Yt, 0.57)) * 1.14; o = S < 0.1 ? 0 : S - 0.027; }
  else { const S = (Math.pow(Yb, 0.65) - Math.pow(Yt, 0.62)) * 1.14; o = S > -0.1 ? 0 : S + 0.027; }
  return +(o * 100).toFixed(1);
}
// composite a translucent colour over an opaque background
function over(fg, bg) {
  const f = rgb(fg), b = rgb(bg), a = f.alpha ?? 1;
  return { mode: "rgb", r: f.r * a + b.r * (1 - a), g: f.g * a + b.g * (1 - a), b: f.b * a + b.b * (1 - a) };
}
const wcag = (a, b) => +c.wcagContrast(a, b).toFixed(2);
const hex = (x) => c.formatHex(c.clampChroma(x, "oklch"));
const inSrgb = (x) => c.inGamut("rgb")(x);
const dE = (a, b) => +c.differenceEuclidean("oklab")(a, b).toFixed(3);
const sim = { normal: (x) => x, deuter: c.filterDeficiencyDeuter(1), prot: c.filterDeficiencyProt(1), trit: c.filterDeficiencyTrit(1) };

function theme(name, T, S, mode) {
  const out = { name, tokens: {}, text: [], graphic: [], grid: null, chroma: [] };
  const surfaces = Object.keys(T).filter((k) => k.startsWith("bg/"));
  for (const [k, v] of Object.entries({ ...T, ...S })) {
    const p = P(v);
    out.tokens[k] = { oklch: v, hex: hex(p), in_srgb: inSrgb(p) };
    if (mode === "dark" && p.c > 0.14) out.chroma.push({ token: k, c: p.c });
  }
  for (const t of ["text/primary", "text/secondary", "text/muted"])
    for (const s of surfaces) {
      const r = wcag(P(T[t]), P(T[s]));
      const need = t === "text/primary" ? [11, 15] : [4.5, Infinity];
      out.text.push({ fg: t, bg: s, wcag: r, apca: apca(P(T[t]), P(T[s])), pass: r >= need[0] && r <= need[1], rule: t === "text/primary" ? "11–15:1" : "≥4.5:1" });
    }
  for (const [k, v] of Object.entries(S))
    for (const s of surfaces) {
      const r = wcag(P(v), P(T[s]));
      out.graphic.push({ fg: k, bg: s, wcag: r, as_text: r >= 4.5, as_graphic: r >= 3 });
    }
  if (T["grid/line"]) out.grid = { wcag_vs_base: wcag(P(T["grid/line"]), P(T["bg/base"])), wcag_vs_panel: wcag(P(T["grid/line"]), P(T["bg/panel"])), rule: "≤1.5:1" };
  if (T["border/subtle"]) out.border = { wcag_vs_panel: wcag(over(P(T["border/subtle"]), P(T["bg/panel"])), P(T["bg/panel"])) };
  return out;
}

// ---------- Dark «مركز القيادة» (V5 §2.2) ----------
const DARK = {
  "bg/base": "oklch(0.19 0.025 255)", "bg/panel": "oklch(0.225 0.028 255)", "bg/panel-raised": "oklch(0.26 0.03 255)",
  "border/subtle": "oklch(0.32 0.03 255 / 0.6)", "text/primary": "oklch(0.92 0.01 255)", "text/secondary": "oklch(0.74 0.02 255)",
  "text/muted": "oklch(0.60 0.02 255)", "grid/line": "oklch(0.28 0.02 255)",
};
const DSTATUS = {
  positive: "oklch(0.72 0.12 155)", "positive-strong": "oklch(0.60 0.10 160)", warning: "oklch(0.82 0.12 85)",
  alert: "oklch(0.72 0.13 55)", critical: "oklch(0.64 0.14 25)", neutral: "oklch(0.60 0.02 255)",
};
// ---------- Light (V5 §2.2 last line; L 0.50–0.60, C ≤ 0.16) ----------
const LIGHT = {
  "bg/base": "oklch(0.985 0.003 255)", "bg/panel": "oklch(1 0 0)", "bg/panel-raised": "oklch(0.965 0.005 255)",
  "border/subtle": "oklch(0.88 0.01 255 / 0.8)", "text/primary": "oklch(0.22 0.02 255)", "text/secondary": "oklch(0.42 0.02 255)",
  "text/muted": "oklch(0.52 0.02 255)", "grid/line": "oklch(0.93 0.005 255)",
};
const LSTATUS = {
  positive: "oklch(0.55 0.13 155)", "positive-strong": "oklch(0.45 0.11 160)", warning: "oklch(0.60 0.13 75)",
  alert: "oklch(0.58 0.15 50)", critical: "oklch(0.52 0.16 25)", neutral: "oklch(0.52 0.02 255)",
};

// ---------- Categorical: 8 hues, L=0.72, C=0.10 ----------
const HUES = [250, 195, 150, 85, 55, 20, 320, 280];
const cat = (h, L = 0.72, C = 0.10) => ({ mode: "oklch", l: L, c: C, h });
function worstDE(a, b) { let m = Infinity, w = ""; for (const [k, f] of Object.entries(sim)) { const d = dE(f(a), f(b)); if (d < m) { m = d; w = k; } } return [m, w]; }
function bestOrder(L, C) {
  let best = null;
  const perm = (arr, l = 0) => {
    if (l === arr.length) {
      if (arr[0] !== 250) return; // keep the brand-ish blue first
      let min = Infinity;
      for (let i = 0; i < arr.length - 1; i++) min = Math.min(min, worstDE(cat(arr[i], L, C), cat(arr[i + 1], L, C))[0]);
      // tie-break: the first 5 (one widget) pairwise worst
      let min5 = Infinity;
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) min5 = Math.min(min5, worstDE(cat(arr[i], L, C), cat(arr[j], L, C))[0]);
      const score = min * 1000 + min5;
      if (!best || score > best.score) best = { order: [...arr], minAdjacent: +min.toFixed(3), minFirst5All: +min5.toFixed(3), score };
      return;
    }
    for (let i = l; i < arr.length; i++) { [arr[l], arr[i]] = [arr[i], arr[l]]; perm(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]]; }
  };
  perm([...HUES]);
  return best;
}
function catReport(L, C, label) {
  const b = bestOrder(L, C);
  const adj = [];
  for (let i = 0; i < 7; i++) { const [d, w] = worstDE(cat(b.order[i], L, C), cat(b.order[i + 1], L, C)); adj.push({ pair: `${b.order[i]}→${b.order[i + 1]}`, normal: dE(cat(b.order[i], L, C), cat(b.order[i + 1], L, C)), worst: d, under: w }); }
  return { label, L, C, order: b.order, hex: b.order.map((h) => hex(cat(h, L, C))), in_srgb: b.order.map((h) => inSrgb(cat(h, L, C))), minAdjacent: b.minAdjacent, minFirst5All: b.minFirst5All, adjacent: adj };
}

const res = {
  dark: theme("مركز القيادة", DARK, DSTATUS, "dark"),
  light: theme("الفاتح", LIGHT, LSTATUS, "light"),
  categorical: [catReport(0.72, 0.10, "V5 كما هي"), catReport(0.72, 0.14, "C=0.14 (أعلى المسموح)")],
  cat_vs_bg: HUES.map((h) => ({ h, wcag_vs_panel: wcag(cat(h), P(DARK["bg/panel"])) })),
};
// variant: alternate L within the allowed 0.68–0.76 band
(function () {
  const L2 = (i) => (i % 2 ? 0.68 : 0.76);
  const order = res.categorical[1].order;
  const cols = order.map((h, i) => cat(h, L2(i), 0.14));
  const adj = []; let min = Infinity;
  for (let i = 0; i < 7; i++) { const [d, w] = worstDE(cols[i], cols[i + 1]); adj.push({ pair: `${order[i]}→${order[i + 1]}`, worst: d, under: w }); min = Math.min(min, d); }
  let min5 = Infinity; for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) min5 = Math.min(min5, worstDE(cols[i], cols[j])[0]);
  res.categorical.push({ label: "C=0.14 + L متناوبة 0.76/0.68", order, hex: cols.map(hex), in_srgb: cols.map(inSrgb), minAdjacent: +min.toFixed(3), minFirst5All: +min5.toFixed(3), adjacent: adj });
})();
console.log(JSON.stringify(res, null, 1));
