/**
 * Brand preview (DEC-10, phase A.1): each option rendered with real components in light, dark and «مركز القيادة»,
 * with every token and the computed contrast of every pair. Colours come only from styles/tokens.ts via CSS variables.
 */
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { apca, hex, over, parseOklch, wcag } from "@/styles/color";
import { CATEGORICAL_HUES, RULES, STATUSES, SURFACES, TEXTS, TYPE, theme, type BrandId, type Mode, type Theme, type TokenName } from "@/styles/tokens";
import { t, tList } from "@/lib/i18n";

const v = (k: TokenName) => `var(--${k.replace("/", "-")})`;
const nf = (x: number, d = 0) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

function vars(th: Theme): CSSProperties {
  return Object.fromEntries(Object.entries(th).map(([k, val]) => [`--${k.replace("/", "-")}`, hex(val)])) as CSSProperties;
}

/* ---------- contrast results ---------- */
export type Row = { fg: TokenName; bg: TokenName; wcag: number; apca: number; rule: "text" | "primary" | "graphic" | "grid"; pass: boolean };

export function contrastRows(th: Theme): Row[] {
  const P = (k: TokenName) => parseOklch(th[k]);
  const rows: Row[] = [];
  const add = (fg: TokenName, bg: TokenName, rule: Row["rule"]) => {
    const f = fg === "border/subtle" ? over(P(fg), P(bg)) : P(fg);
    const w = wcag(f, P(bg));
    const pass = rule === "primary" ? w >= RULES.primaryRange[0] && w <= RULES.primaryRange[1]
      : rule === "text" ? w >= RULES.textMin : rule === "graphic" ? w >= RULES.graphicMin : w <= RULES.gridMax;
    rows.push({ fg, bg, wcag: w, apca: apca(f, P(bg)), rule, pass });
  };
  for (const s of SURFACES) for (const x of TEXTS) add(x, s, x === "text/primary" ? "primary" : "text");
  for (const s of SURFACES) add("accent", s, "graphic");
  add("accent/on", "accent", "text");
  add("text/primary", "accent/soft", "text");
  for (const k of STATUSES) { add(k, "bg/panel", "text"); add(k, "bg/panel-raised", "graphic"); }
  CATEGORICAL_HUES.forEach((_, i) => add(`cat/${i + 1}` as TokenName, "bg/panel", "graphic"));
  add("grid/line", "bg/panel", "grid");
  add("border/subtle", "bg/panel", "grid");
  return rows;
}

const RULE_KEY = { text: "ruleText", primary: "rulePrimary", graphic: "ruleGraphic", grid: "ruleGrid" } as const;

function ContrastTable({ th, mode }: { th: Theme; mode: Mode }) {
  const rows = contrastRows(th);
  const fail = rows.filter((r) => !r.pass).length;
  return (
    <details className="mt-3 rounded-lg" style={{ background: v("bg/panel"), color: v("text/secondary") }}>
      <summary className="cursor-pointer px-4 py-3 text-sm" style={{ color: v("text/primary") }}>
        {t("brandPreview.contrast.title")} · {t(mode === "light" ? "brandPreview.light" : "brandPreview.dark")} · {t("brandPreview.contrast.summary", { n: rows.length, fail })}
      </summary>
      <div className="overflow-x-auto px-4 pb-4">
        <table className="w-full text-xs">
          <thead>
            <tr style={{ color: v("text/muted") }}>
              {(["pair", "surface", "wcag", "apca", "rule", "result"] as const).map((k) => <th key={k} className="py-2 text-start font-medium">{t(`brandPreview.contrast.${k}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} style={{ borderTop: `1px solid ${v("border/subtle")}` }}>
                <td className="py-1.5">
                  <span className="inline-block size-3 rounded-sm align-middle" style={{ background: v(r.fg), outline: `1px solid ${v("border/subtle")}` }} />{" "}
                  {r.fg.startsWith("cat/") ? r.fg : t(`brandPreview.tokens.${r.fg}`)}
                </td>
                <td>{t(`brandPreview.tokens.${r.bg}`)}</td>
                <td className="num" dir="ltr">{nf(r.wcag, 2)}:1</td>
                <td className="num" dir="ltr">{nf(r.apca, 1)}</td>
                <td>{t(`brandPreview.contrast.${RULE_KEY[r.rule]}`)}</td>
                <td style={{ color: r.pass ? v("status/positive") : v("status/critical") }}>{r.pass ? "✓ " : "✗ "}{t(r.pass ? "brandPreview.contrast.pass" : "brandPreview.contrast.fail")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/* ---------- palette ---------- */
function Swatch({ k, th, label }: { k: TokenName; th: Theme; label?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs" style={{ color: v("text/secondary") }}>
      <span className="size-7 shrink-0 rounded-md" style={{ background: v(k), boxShadow: `inset 0 0 0 1px ${v("border/subtle")}` }} />
      <span className="leading-tight">
        <span style={{ color: v("text/primary") }}>{label ?? t(`brandPreview.tokens.${k}`)}</span>
        <br /><span className="num" dir="ltr" style={{ color: v("text/muted") }}>{hex(th[k])}</span>
      </span>
    </div>
  );
}

function Palette({ th }: { th: Theme }) {
  const group = (title: string, children: ReactNode) => (
    <div>
      <div className="mb-2 text-xs font-medium" style={{ color: v("text/muted") }}>{title}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>
    </div>
  );
  return (
    <div className="grid gap-4">
      {group(t("brandPreview.groups.surfaces"), [...SURFACES, "border/subtle" as const, "grid/line" as const].map((k) => <Swatch key={k} k={k} th={th} />))}
      {group(t("brandPreview.groups.text"), TEXTS.map((k) => <Swatch key={k} k={k} th={th} />))}
      {group(t("brandPreview.groups.accent"), (["accent", "accent/on", "accent/soft"] as const).map((k) => <Swatch key={k} k={k} th={th} />))}
      {group(t("brandPreview.groups.status"), STATUSES.map((k) => <Swatch key={k} k={k} th={th} />))}
      <div>
        <div className="mb-2 text-xs font-medium" style={{ color: v("text/muted") }}>{t("brandPreview.groups.categorical")}</div>
        <div className="flex gap-1.5">
          {CATEGORICAL_HUES.map((_, i) => {
            const k = `cat/${i + 1}` as TokenName;
            return <div key={k} className="flex-1"><div className="h-7 rounded-md" style={{ background: v(k) }} /><div className="num mt-1 text-center text-[10px]" dir="ltr" style={{ color: v("text/muted") }}>{i + 1}</div></div>;
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- sample components ---------- */
const card: CSSProperties = { background: v("bg/panel"), borderRadius: 12, padding: TYPE.cardPadding, boxShadow: `inset 0 0 0 1px ${v("border/subtle")}` };
const titleStyle: CSSProperties = { color: v("text/secondary"), fontSize: "0.85em", marginBottom: TYPE.titleGap };

function Kpi({ mode, label, value, delta, unit, lowerIsBetter = false, base }: { mode: Mode; label: string; value: string; delta: number; unit: string; lowerIsBetter?: boolean; base: number }) {
  const good = lowerIsBetter ? delta <= 0 : delta >= 0;
  const spark = [71, 74, 72, 77, 79, 78, 82, 84, 83, 87.4];
  const w = 120, h = 32, min = 68, max = 90;
  const pts = spark.map((s, i) => [(i / (spark.length - 1)) * w, h - ((s - min) / (max - min)) * h]);
  const last = pts[pts.length - 1];
  return (
    <div style={{ ...card, fontSize: base }}>
      <div style={titleStyle}>{label}</div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="num" dir="ltr" style={{ color: v("text/primary"), fontSize: base === TYPE.command.base ? TYPE.command.kpi : TYPE.standard.kpi, fontWeight: mode === "dark" ? TYPE.standard.kpiWeightDark : TYPE.standard.kpiWeightLight, lineHeight: 1.1, textAlign: "end" }}>{value}</div>
          <div className="mt-1 text-[0.8em]" style={{ color: v(good ? "status/positive" : "status/critical") }}>
            <span className="num" dir="ltr">{delta >= 0 ? "▲" : "▼"} {nf(Math.abs(delta), 1)}{unit === "%" ? "%" : ""}</span> {unit === "%" ? "" : `${unit} `}{t("brandPreview.sample.kpiDelta")}
          </div>
        </div>
        <svg width={w} height={h + 4} viewBox={`-2 -2 ${w + 4} ${h + 6}`} aria-hidden>
          <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={v("text/muted")} strokeWidth={1.5} />
          <circle cx={last[0]} cy={last[1]} r={3} fill={v("accent")} />
        </svg>
      </div>
    </div>
  );
}

function Gauge() {
  const value = 78, target = 90, prev = 74;
  const cx = 90, cy = 86, r = 66, start = 150, sweep = 240;
  const pt = (pct: number, rr = r) => { const a = ((start + (sweep * pct) / 100) * Math.PI) / 180; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; };
  const arc = (a: number, b: number, rr = r) => { const [x1, y1] = pt(a, rr), [x2, y2] = pt(b, rr); return `M ${x1} ${y1} A ${rr} ${rr} 0 ${(sweep * (b - a)) / 100 > 180 ? 1 : 0} 1 ${x2} ${y2}`; };
  const bands: [number, number, TokenName][] = [[0, 70, "status/critical"], [70, 85, "status/warning"], [85, 100, "status/positive"]];
  const band = bands.find(([a, b]) => value >= a && value < b)!;
  const [tx1, ty1] = pt(target, r - 12), [tx2, ty2] = pt(target, r + 12);
  const [px, py] = pt(prev, r + 16);
  return (
    <div style={card}>
      <div style={titleStyle}>{t("brandPreview.sample.gaugeLabel")}</div>
      <svg viewBox="0 0 180 134" className="mx-auto block w-full max-w-[220px]" role="img" aria-label={t("brandPreview.sample.gaugeLabel")}>
        {bands.map(([a, b, k]) => <path key={k} d={arc(a, b, r + 11)} stroke={v(k)} strokeWidth={3} fill="none" opacity={0.85} />)}
        <path d={arc(0, 100)} stroke={v("grid/line")} strokeWidth={12} fill="none" strokeLinecap="round" />
        <path d={arc(0, value)} stroke={v(band[2])} strokeWidth={12} fill="none" strokeLinecap="round" />
        <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} stroke={v("text/primary")} strokeWidth={2} />
        <circle cx={px} cy={py} r={3} fill={v("text/muted")} />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize={28} fontWeight={600} fill={v("text/primary")} className="num">{value}%</text>
      </svg>
      <div className="mt-1 text-center text-[0.8em]" style={{ color: v("text/secondary") }}>
        {t("brandPreview.sample.kpiTarget")} <span className="num" dir="ltr">{target}%</span> · {t("brandPreview.sample.gaugePrev")} <span className="num" dir="ltr">{prev}%</span>
      </div>
    </div>
  );
}

function Ranked() {
  const names = tList("brandPreview.sample.clusters");
  const vals = [412, 356, 298, 241, 187, 96];
  const max = Math.max(...vals);
  return (
    <div style={card}>
      <div style={titleStyle}>{t("brandPreview.sample.rankedTitle")}</div>
      <div className="grid grid-cols-[max-content_1fr_max-content] items-center gap-x-3 gap-y-2 text-[0.85em]">
        {names.map((n, i) => (
          <Fragment key={n}>
            <span style={{ color: v(i === 1 ? "text/primary" : "text/secondary") }}>{n}</span>
            <span className="block h-3 rounded-sm" style={{ width: `${(vals[i] / max) * 100}%`, background: v(i === 1 ? "accent" : "status/neutral"), opacity: i === 1 ? 1 : 0.7 }} />
            <span className="num text-end" dir="ltr" style={{ color: v(i === 1 ? "text/primary" : "text/secondary") }}>{vals[i]}</span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function Table() {
  const teams = tList("brandPreview.sample.teams");
  const rows = [[124, 18, 3], [96, 22, 41], [71, 7, 12], [38, 4, 36]];
  const max = 124;
  return (
    <div style={card}>
      <div style={titleStyle}>{t("brandPreview.sample.tableTitle")}</div>
      <table className="w-full text-[0.85em]">
        <thead>
          <tr style={{ color: v("text/muted") }}>
            {(["colTeam", "colOpen", "colReopened", "colLast"] as const).map((k) => <th key={k} className="pb-2 text-start font-medium">{t(`brandPreview.sample.${k}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {teams.map((n, i) => {
            const [open, re, days] = rows[i];
            const late = days > 30;
            return (
              <tr key={n} style={{ borderTop: `1px solid ${v("border/subtle")}` }}>
                <td className="py-2" style={{ color: v("text/primary") }}>{n}</td>
                <td className="py-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2 rounded-sm" style={{ width: `${(open / max) * 56}px`, background: v("status/neutral") }} />
                    <span className="num" dir="ltr" style={{ color: v("text/secondary") }}>{open}</span>
                  </div>
                </td>
                <td className="num py-2" dir="ltr" style={{ color: v("text/secondary"), textAlign: "end" }}>{re}</td>
                <td className="py-2" style={{ color: v(late ? "status/critical" : "text/secondary") }}>{late ? "● " : ""}<span className="num" dir="ltr">{days}</span> {t("brandPreview.sample.days")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Stack() {
  const names = tList("brandPreview.sample.priorities");
  const share = [9, 23, 38, 22, 8];
  return (
    <div style={card}>
      <div style={titleStyle}>{t("brandPreview.sample.stackTitle")}</div>
      <div className="flex h-4 overflow-hidden rounded-sm" style={{ gap: 2 }}>
        {share.map((s, i) => <span key={i} style={{ width: `${s}%`, background: v(`cat/${i + 1}` as TokenName) }} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.8em]" style={{ color: v("text/secondary") }}>
        {names.map((n, i) => (
          <span key={n} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: v(`cat/${i + 1}` as TokenName) }} />{n} <span className="num" dir="ltr">{share[i]}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function ModePanel({ brand, mode }: { brand: BrandId; mode: Mode }) {
  const th = theme(brand, mode);
  return (
    <div className="rounded-2xl p-4" style={{ ...vars(th), background: v("bg/base"), color: v("text/primary"), fontSize: TYPE.standard.base }} data-testid={`preview-${brand}-${mode}`}>
      <div className="mb-3 text-sm font-medium" style={{ color: v("text/secondary") }}>{t(mode === "light" ? "brandPreview.light" : "brandPreview.dark")}</div>
      <div className="grid gap-3">
        <div className="flex gap-2">
          <span className="rounded-lg px-3 py-1.5 text-sm font-medium" style={{ background: v("accent"), color: v("accent/on") }}>{t(`brandPreview.brands.${brand}.name`)}</span>
          <span className="rounded-lg px-3 py-1.5 text-sm" style={{ background: v("accent/soft"), color: v("text/primary") }}>{t("brandPreview.tokens.accent/soft")}</span>
        </div>
        <Kpi mode={mode} label={t("brandPreview.sample.kpiLabel")} value="87.4%" delta={2.1} unit={t("brandPreview.sample.points")} base={TYPE.standard.base} />
        <div className="grid gap-3 sm:grid-cols-2"><Gauge /><Ranked /></div>
        <Table />
        <Stack />
        <div style={card}><Palette th={th} /></div>
      </div>
      <ContrastTable th={th} mode={mode} />
    </div>
  );
}

function CommandStrip({ brand }: { brand: BrandId }) {
  const th = theme(brand, "dark");
  const labels = tList("brandPreview.sample.commandKpis");
  const values = ["1,284", "37", "112", "87.4%"];
  const deltas = [-3.2, 1.0, -0.8, 2.1];
  const units = ["%", "%", "%", t("brandPreview.sample.points")];
  return (
    <div className="rounded-2xl p-4" style={{ ...vars(th), background: v("bg/base"), fontSize: TYPE.command.base }}>
      <div className="mb-3 font-medium" style={{ color: v("text/secondary") }}>{t("brandPreview.command")}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {labels.map((l, i) => <Kpi key={l} mode="dark" label={l} value={values[i]} delta={deltas[i]} unit={units[i]} lowerIsBetter={i < 3} base={TYPE.command.base} />)}
      </div>
    </div>
  );
}

export function BrandOption({ brand }: { brand: BrandId }) {
  return (
    <section className="grid gap-4" aria-labelledby={`brand-${brand}`}>
      <header>
        <h2 id={`brand-${brand}`} className="text-lg font-bold text-ink">{t(`brandPreview.brands.${brand}.name`)}</h2>
        <p className="mt-1 max-w-[60ch] text-sm text-muted">{t(`brandPreview.brands.${brand}.why`)}</p>
      </header>
      <div className="grid gap-4 xl:grid-cols-2">
        <ModePanel brand={brand} mode="light" />
        <ModePanel brand={brand} mode="dark" />
      </div>
      <CommandStrip brand={brand} />
    </section>
  );
}
