"use client";
import { DatasetOptions } from "@/components/dataset-options";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Brain, Table2, Wand2 } from "lucide-react";
import { api } from "@/lib/api";
import type { DatasetFull, DatasetMeta, DsColumn } from "@/lib/types";
import { profileDataset } from "@/lib/cortex/profile";
import { Alert, Empty, PageHeader, Sheet, Skeleton, SyntheticBanner } from "@/components/ui";
import { DataGrid } from "@/components/explorer/grid";
import { ColumnPanel } from "@/components/explorer/column-panel";
import { AnalysisPanel } from "@/components/cortex/analysis";
import { AutoBuild } from "@/components/cortex/auto-build";
import { useAuth } from "@/components/auth";

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Explorer />
    </Suspense>
  );
}

function Explorer() {
  const params = useSearchParams();
  const router = useRouter();
  const { me } = useAuth();
  const [list, setList] = useState<DatasetMeta[] | null>(null);
  const [ds, setDs] = useState<DatasetFull | null>(null);
  const [col, setCol] = useState<string | null>(null);
  const [tab, setTab] = useState<"table" | "analysis">("table");
  const [build, setBuild] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = params.get("id") ?? "";
  const canEdit = !!me?.roles.some((r) => ["report_editor", "data_steward", "platform_admin"].includes(r));
  const canBuild = !!me?.roles.some((r) => ["report_editor", "data_steward", "approver", "platform_admin"].includes(r));

  useEffect(() => {
    api.datasets().then((l) => {
      const ok = l.filter((d) => d.status !== "rejected");
      setList(ok);
      if (!id && ok[0]) router.replace(`/explorer?id=${ok[0].id}`);
    }).catch((e) => setError(e.message));
  }, [id, router]);

  useEffect(() => {
    if (!id) return;
    setDs(null); setCol(null);
    api.dataset(id).then((d) => { setDs(d); if (params.get("build") === "1") setBuild(true); }).catch((e) => setError(e.message));
  }, [id, params]);

  const profile = useMemo(() => (ds ? profileDataset(ds.rows, ds.columns) : null), [ds]);
  const colProfile = profile?.columns.find((c) => c.name === col);

  async function saveColumn(patch: Partial<DsColumn>) {
    if (!ds || !col) return;
    const cols = await api.updateColumn(ds.id, col, patch);
    setDs({ ...ds, columns: cols, viz: null });
  }

  return (
    <div>
      <PageHeader
        title="مستكشف البيانات"
        subtitle="افحصي الجدول، وصحّحي تفسير أي عمود، ثم دعي النظام يبني اللوحة"
        actions={
          <>
            {list && list.length > 0 && (
              <select className="field w-auto max-w-[18rem]" value={id} onChange={(e) => router.push(`/explorer?id=${e.target.value}`)} aria-label="الجدول">
                <DatasetOptions list={list} />
              </select>
            )}
            {ds && canBuild && <button className="btn btn-primary" onClick={() => setBuild(true)}><Wand2 className="size-4" aria-hidden /> ابنِ لوحة تلقائياً</button>}
          </>
        }
      />
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {list && list.length === 0 && <Empty icon={<Table2 className="size-8" />} title="لا توجد جداول بعد">ارفعي ملف Excel من صفحة «رفع البيانات».</Empty>}

      {ds && profile ? (
        <>
          {ds.synthetic && <SyntheticBanner />}
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <div className="flex rounded-full bg-surface-2 p-1" role="tablist">
              {([["table", "الجدول", Table2], ["analysis", "تحليل Cortex", Brain]] as const).map(([k, l, I]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={`flex min-h-9 items-center gap-1.5 rounded-full px-4 ${tab === k ? "bg-surface-1 font-medium shadow-sm" : "text-muted"}`}>
                  <I className="size-4" aria-hidden /> {l}
                </button>
              ))}
            </div>
            <span className="chip bg-surface-2 text-muted"><span className="num">{profile.rows.toLocaleString("en-US")}</span> صف · <span className="num">{profile.columns.length}</span> عمود</span>
            <span className={`chip ${profile.quality.score >= 80 ? "bg-good-bg text-good" : profile.quality.score >= 60 ? "bg-warn-bg text-warn" : "bg-bad-bg text-bad"}`}>الجودة <span className="num">{profile.quality.score}</span>/100</span>
            {ds.status !== "published" && <span className="chip bg-warn-bg text-warn">بانتظار الاعتماد</span>}
          </div>

          {tab === "table" ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
              <DataGrid rows={ds.rows} columns={profile.columns} selected={col ?? undefined} onSelect={setCol} />
              <aside className="hidden xl:block">
                <div className="card sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto p-4 scroll-thin">
                  {colProfile ? <ColumnPanel c={colProfile} canEdit={canEdit} onSave={saveColumn} /> : <p className="text-sm text-muted">اضغطي اسم أي عمود لعرض ذكائه: نوعه، دوره، إحصاءاته، جودته — وتصحيح تفسيره.</p>}
                </div>
              </aside>
            </div>
          ) : (
            <AnalysisPanel profile={profile} />
          )}

          <div className="xl:hidden">
            <Sheet open={!!colProfile} onClose={() => setCol(null)} title="ذكاء العمود">
              {colProfile && <ColumnPanel c={colProfile} canEdit={canEdit} onSave={saveColumn} />}
            </Sheet>
          </div>
          <Sheet open={build} onClose={() => setBuild(false)} title="بناء لوحة تلقائياً">
            <p className="mb-3 text-sm text-muted">يحلل «{ds.name}» ويختار الأسئلة والرسوم ويبني لوحة مسودة. الحسابات كلها من البيانات المخزنة.</p>
            <AutoBuild ds={ds} onClose={() => setBuild(false)} />
          </Sheet>
        </>
      ) : id && !error ? (
        <div className="grid gap-3"><Skeleton className="h-10 w-80" /><Skeleton className="h-96" /></div>
      ) : null}
    </div>
  );
}
