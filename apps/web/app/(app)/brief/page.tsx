"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { BrainCircuit, CircleHelp, FileSearch, Network, RefreshCw, ShieldCheck, Sparkles, Table2 } from "lucide-react";
import { api } from "@/lib/api";
import type { DatasetFull, DatasetMeta } from "@/lib/types";
import { buildBrief, consultPayload, sanitizeConsult, type Consult } from "@/lib/cortex/findings";
import { periodLabel } from "@/lib/format";
import { Alert, Empty, Skeleton, SyntheticBanner } from "@/components/ui";
import { DatasetOptions } from "@/components/dataset-options";
import { InsightNetwork } from "@/components/brief/insight-network";
import { InsightCard, KpiTile, PresentButton, Presenter, Priorities, Scr, titleOf } from "@/components/brief/brief-view";

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-[70vh]" />}>
      <BriefPage />
    </Suspense>
  );
}

/** Small stable hash so a cached consulting layer is reused only for exactly the same findings. */
function sig(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

function BriefPage() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id") ?? "";
  const [list, setList] = useState<DatasetMeta[] | null>(null);
  const [ds, setDs] = useState<DatasetFull | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [consult, setConsult] = useState<Consult | null>(null);
  const [aiState, setAiState] = useState<"idle" | "run" | "done" | "fail">("idle");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [present, setPresent] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    api.datasets().then((l) => {
      const ok = l.filter((d) => d.status !== "rejected" && d.rows > 0);
      setList(ok);
      if (!id && ok[0]) router.replace(`/brief?id=${(ok.find((d) => d.status === "published") ?? ok[0]).id}`);
    }).catch((e) => setError(e.message));
  }, [id, router]);

  useEffect(() => {
    if (!id) return;
    setDs(null); setConsult(null); setAiState("idle"); setAiNote(null); setError(null);
    api.dataset(id).then(setDs).catch((e) => setError(e.message));
  }, [id]);

  const brief = useMemo(() => (ds ? buildBrief(ds.name, ds.rows, ds.columns) : null), [ds]);
  const payload = useMemo(() => (brief ? consultPayload(brief) : null), [brief]);
  const key = useMemo(() => (payload ? `sehat.brief.${id}.${sig(JSON.stringify(payload))}` : ""), [payload, id]);

  const runAi = useCallback(async (force = false) => {
    if (!brief || !payload || !brief.insights.length) return;
    if (!force) {
      const cached = store.get(key);
      if (cached) { try { setConsult(JSON.parse(cached)); setAiState("done"); return; } catch { /* ignore broken cache */ } }
    }
    setAiState("run"); setAiNote(null);
    try {
      const raw = await api.cortexConsult(id, payload);
      const { consult: c, rejected } = sanitizeConsult(raw, brief);
      setConsult(c); setAiState("done");
      store.set(key, JSON.stringify(c));
      if (rejected) setAiNote(`استُبعدت ${rejected} عبارة من صياغة الذكاء الاصطناعي لأنها تضمنت أرقاماً غير محسوبة من البيانات، وعُرضت الصياغة المحسوبة بدلاً منها.`);
    } catch (e) {
      setAiState("fail"); setAiNote((e as Error).message);
    }
  }, [brief, payload, key, id]);

  useEffect(() => { if (brief && aiState === "idle") runAi(); }, [brief, aiState, runAi]);

  const jump = (fid: string) => { setActive(fid); document.getElementById(`ins-${fid}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const head = consult?.headline || brief?.insights[0]?.title || ds?.name || "";

  return (
    <div>
      {/* ---------------- hero ---------------- */}
      <section className="relative overflow-hidden rounded-3xl bg-[#070b16] px-4 pt-5 pb-8 text-white shadow-xl sm:px-8 sm:pt-7 sm:pb-10">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(50rem_30rem_at_90%_-20%,rgba(59,108,246,.35),transparent),radial-gradient(36rem_26rem_at_0%_120%,rgba(20,184,166,.18),transparent)]" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-200"><BrainCircuit className="size-3.5" aria-hidden /> الإحاطة التنفيذية</span>
            <span className="flex-1" />
            {list && list.length > 0 && (
              <select className="h-10 max-w-[16rem] rounded-full border border-white/15 bg-white/10 px-3 text-sm text-white [&_option]:text-ink" value={id} onChange={(e) => router.push(`/brief?id=${e.target.value}`)} aria-label="مصدر البيانات">
                <DatasetOptions list={list} />
              </select>
            )}
            {brief && brief.insights.length > 0 && <PresentButton onClick={() => setPresent(true)} />}
          </div>

          {error && <div className="mt-4"><Alert kind="error">{error}</Alert></div>}
          {list && list.length === 0 && <div className="mt-6 text-slate-300"><Empty icon={<Table2 className="size-8" />} title="لا توجد بيانات بعد">ارفعي ملف Excel من صفحة «البيانات» ثم عودي هنا.</Empty></div>}

          {!brief && id && !error && <div className="mt-6 grid gap-3"><Skeleton className="h-12 w-3/4 bg-white/10" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-32 bg-white/10" />)}</div></div>}

          {brief && (
            <>
              <p className="mt-6 text-sm text-slate-400">{brief.name}{brief.period ? ` · ${periodLabel(brief.period.first)} – ${periodLabel(brief.period.last)}` : ""} · <span className="num">{brief.rows.toLocaleString("en-US")}</span> سجل · جودة <span className="num">{brief.quality}</span>/100</p>
              <h1 className="mt-2 max-w-5xl text-2xl leading-tight font-bold text-balance sm:text-4xl">
                {aiState === "run" && !consult ? <span className="inline-flex items-center gap-2 text-slate-300"><Sparkles className="size-6 animate-pulse text-sky-300" aria-hidden /> يحلل المستشار الذكي الاستنتاجات…</span> : head}
              </h1>
              {brief.kpis.length > 0 && <div className="mt-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">{brief.kpis.map((k) => <KpiTile key={k.id} f={k} theme="dark" />)}</div>}

              {brief.insights.length > 0 && (
                <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
                  <div className="rounded-3xl bg-white/[.03] p-3 ring-1 ring-white/10 sm:p-5">
                    <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200"><Network className="size-4 text-sky-300" aria-hidden /> شبكة الاستنتاجات</p>
                    <InsightNetwork brief={brief} active={active} titles={Object.fromEntries(brief.insights.map((f) => [f.id, titleOf(f, consult)]))} onSelect={jump} />
                  </div>
                  <div className="flex flex-col gap-4">
                    {consult ? <Scr c={consult} theme="dark" /> : aiState === "run" ? <div className="grid gap-3">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-24 bg-white/10" />)}</div> : null}
                    <div className="rounded-2xl bg-white/[.04] p-4">
                      <p className="text-xs font-semibold text-slate-400">أهم الاستنتاجات</p>
                      <ol className="mt-2 grid gap-1.5">
                        {brief.insights.map((f, k) => (
                          <li key={f.id}>
                            <button onClick={() => jump(f.id)} onMouseEnter={() => setActive(f.id)} onMouseLeave={() => setActive(null)} className="flex w-full gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm text-slate-200 hover:bg-white/5">
                              <span className="num w-5 shrink-0 font-bold text-slate-500">{k + 1}</span><span className="min-w-0">{titleOf(f, consult)}</span>
                            </button>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* ---------------- body ---------------- */}
      {brief && ds && (
        <div className="py-6">
          {ds.synthetic && <SyntheticBanner />}
          {ds.status !== "published" && <div className="mb-4"><Alert kind="info">هذه البيانات لم تُعتمد بعد — الاستنتاجات للمراجعة الداخلية حتى اعتمادها.</Alert></div>}
          {aiNote && <div className="mb-4"><Alert kind={aiState === "fail" ? "error" : "info"} onClose={() => setAiNote(null)}>{aiState === "fail" ? `تعذّرت القراءة الاستشارية: ${aiNote}. الاستنتاجات والأرقام أدناه محسوبة كاملة دون الذكاء الاصطناعي.` : aiNote}</Alert></div>}

          {brief.insights.length === 0 ? (
            <Empty icon={<FileSearch className="size-8" />} title="لا توجد استنتاجات كافية">تحتاج البيانات إلى عمود رقمي أو عمود تصنيفي/حالة على الأقل، ويفضّل عمود تاريخ. صحّحي تفسير الأعمدة من <Link className="text-primary underline" href={`/explorer?id=${ds.id}`}>المستكشف</Link>.</Empty>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">الاستنتاجات بالتفصيل</h2>
                <span className="flex-1" />
                <button className="btn btn-outline min-h-9 px-3 text-sm" onClick={() => runAi(true)} disabled={aiState === "run"}><RefreshCw className={`size-4 ${aiState === "run" ? "animate-spin" : ""}`} aria-hidden /> {aiState === "run" ? "جارٍ التحليل…" : "إعادة القراءة الاستشارية"}</button>
                <Link className="btn btn-tonal min-h-9 px-3 text-sm" href={`/explorer?id=${ds.id}&build=1`}><Sparkles className="size-4" aria-hidden /> ابنِ لوحة من هذه البيانات</Link>
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                {brief.insights.map((f, k) => <InsightCard key={f.id} f={f} n={k + 1} consult={consult} />)}
              </div>

              {consult && consult.priorities.length > 0 && (
                <section className="mt-8">
                  <h2 className="mb-3 text-lg font-bold">الأولويات المقترحة</h2>
                  <Priorities c={consult} brief={brief} onJump={jump} />
                </section>
              )}
              {consult && consult.questions.length > 0 && (
                <section className="mt-6 card p-4">
                  <p className="flex items-center gap-1.5 text-sm font-semibold"><CircleHelp className="size-4 text-primary" aria-hidden /> أسئلة يطرحها الرئيس التنفيذي على فريقه</p>
                  <ul className="mt-2 grid gap-1.5 text-sm">{consult.questions.map((q, k) => <li key={k}>• {q}</li>)}</ul>
                </section>
              )}
            </>
          )}

          {brief.caveats.length > 0 && (
            <div className="mt-6"><Alert kind="info"><b>تحفظات على البيانات:</b> {brief.caveats.join(" · ")}</Alert></div>
          )}
          <p className="mt-6 flex items-start gap-2 text-xs text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden />
            كل رقم في هذه الإحاطة محسوب برمجياً من البيانات المخزنة. الذكاء الاصطناعي يتلقى الاستنتاجات المجمّعة فقط (لا صفوف ولا بيانات أفراد)، ويصوغ العناوين والتوصيات، وتُرفض آلياً أي عبارة يذكر فيها رقماً غير محسوب. التوصيات مقترحات إدارية للتحقق وليست قرارات.
          </p>
        </div>
      )}

      {present && brief && <Presenter brief={brief} consult={consult} onClose={() => setPresent(false)} />}
    </div>
  );
}
