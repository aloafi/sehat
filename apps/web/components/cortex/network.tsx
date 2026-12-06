"use client";

/**
 * «شبكة القرار»: the decision pipeline drawn as a layered network. Each layer lights up
 * when its stage finishes, so the person watching sees how the system reached the dashboard.
 */
type Status = "wait" | "run" | "ok" | "skip" | "fail";
type Stage = { key: string; status: Status };

const LAYERS: { stage: string[]; title: string; nodes: string[] }[] = [
  { stage: ["read"], title: "البيانات", nodes: ["الملف"] },
  { stage: ["understand", "quality"], title: "الفهم", nodes: ["الأعمدة", "المعنى", "الجودة"] },
  { stage: ["questions"], title: "الأسئلة", nodes: ["الرقم", "الاتجاه", "المقارنة", "الحصص"] },
  { stage: ["rank"], title: "الرسوم", nodes: ["عدّاد", "خط", "أعمدة", "حلقة", "حرارية"] },
  { stage: ["ai"], title: "الذكاء الاصطناعي", nodes: ["القرار"] },
  { stage: ["compose", "validate"], title: "التحقق", nodes: ["الترتيب", "الصحة"] },
  { stage: ["save"], title: "اللوحة", nodes: ["المسودة"] },
];

const W = 560, H = 236, TOP = 22, BOTTOM = 196;

function layerStatus(stages: Stage[], keys: string[]): Status {
  const s = keys.map((k) => stages.find((x) => x.key === k)?.status ?? "wait");
  if (s.includes("fail")) return "fail";
  if (s.includes("run")) return "run";
  if (s.every((x) => x === "ok")) return "ok";
  if (s.every((x) => x === "ok" || x === "skip")) return s.includes("ok") ? "ok" : "skip";
  return s.some((x) => x !== "wait") ? "run" : "wait";
}

const NODE: Record<Status, string> = {
  wait: "fill-surface-2 stroke-outline-strong",
  run: "fill-primary-container stroke-primary animate-pulse",
  ok: "fill-good stroke-good",
  skip: "fill-surface-3 stroke-outline-strong",
  fail: "fill-bad stroke-bad",
};
const EDGE: Record<Status, string> = { wait: "stroke-outline", run: "stroke-primary", ok: "stroke-good", skip: "stroke-outline-strong", fail: "stroke-bad" };

export function DecisionNetwork({ stages }: { stages: Stage[] }) {
  const n = LAYERS.length;
  // RTL: the data enters on the right and the dashboard comes out on the left.
  const x = (i: number) => W - 34 - (i * (W - 80)) / (n - 1);
  const ys = (k: number) => Array.from({ length: k }, (_, j) => (k === 1 ? (TOP + BOTTOM) / 2 : TOP + 12 + (j * (BOTTOM - TOP - 24)) / (k - 1)));
  const st = LAYERS.map((l) => layerStatus(stages, l.stage));

  return (
    <figure className="rounded-2xl border border-outline bg-surface-1 p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="شبكة القرار: من البيانات إلى اللوحة">
        {LAYERS.slice(1).map((l, i) => {
          const a = ys(LAYERS[i].nodes.length), b = ys(l.nodes.length);
          return a.flatMap((ya, p) => b.map((yb, q) => (
            <line key={`${i}-${p}-${q}`} x1={x(i) - 9} y1={ya} x2={x(i + 1) + 9} y2={yb} strokeWidth={st[i + 1] === "wait" ? 0.8 : 1.4} className={`${EDGE[st[i + 1]]} transition-colors duration-500`} opacity={0.7} />
          )));
        })}
        {LAYERS.map((l, i) => (
          <g key={l.title}>
            {ys(l.nodes.length).map((y, j) => (
              <g key={j}>
                <circle cx={x(i)} cy={y} r={l.nodes.length === 1 ? 12 : 8} strokeWidth={1.5} className={`${NODE[st[i]]} transition-colors duration-500`}>
                  <title>{`${l.title}: ${l.nodes[j]}`}</title>
                </circle>
              </g>
            ))}
            <text x={x(i)} y={H - 10} textAnchor="middle" className={`text-[12.5px] font-medium ${st[i] === "wait" ? "fill-muted" : "fill-ink"}`}>{l.title}</text>
          </g>
        ))}
      </svg>
      <figcaption className="px-2 pb-1 text-[11px] text-muted">شبكة القرار — كل طبقة تضيء عند اكتمالها. الحسابات في المحرك، والذكاء الاصطناعي يختار بين خيارات صالحة فقط.</figcaption>
    </figure>
  );
}
