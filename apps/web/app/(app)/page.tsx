"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrainCircuit, LayoutGrid, Pencil } from "lucide-react";
import { api } from "@/lib/api";
import type { Dashboard, DashboardMeta } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, Skeleton } from "@/components/ui";
import { DashboardView } from "@/components/dashboard-view";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";
import KpiDashboard from "./kpi/page";

export default function Home() {
  const { me } = useAuth();
  const [state, setState] = useState<"loading" | "none" | "ok">("loading");
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [all, setAll] = useState<DashboardMeta[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function open(id: string) {
    try {
      setDash(await api.dashboard(id, "view"));
      setState("ok");
    } catch (e) {
      setError((e as Error).message);
      setState("none");
    }
  }

  useEffect(() => {
    if (!me || !can.home(me.roles)) return;
    api.dashboards().then((l) => setAll(l.filter((d) => d.published_at))).catch(() => {});
    api.homeDashboard().then((id) => (id ? open(id) : setState("none"))).catch(() => setState("none"));
  }, [me]);

  if (me && !can.home(me.roles)) return <Alert>استخدمي القائمة للانتقال إلى الصفحات المتاحة لك.</Alert>;
  if (state === "loading") return <div className="grid gap-4"><Skeleton className="h-10 w-72" /><div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-80" /></div>;
  if (state === "none" || !dash) return <><>{error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}</><KpiDashboard /></>;

  const studio = me && can.studio(me.roles);
  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[1.6rem] leading-tight font-normal sm:text-[2rem]">{dash.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {dash.published_at ? `آخر نشر ${fmtDateTime(dash.published_at)}` : "معاينة غير منشورة"}
            {dash.description ? ` · ${dash.description}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {all.length > 1 && (
            <select className="field w-auto" value={dash.id} onChange={(e) => open(e.target.value)} aria-label="اختيار اللوحة">
              {all.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          )}
          {(() => { const w = dash.layout.find((x) => x.kind === "chart"); return w && w.kind === "chart" ? <Link href={`/brief?id=${w.dataset_id}`} className="btn btn-primary"><BrainCircuit className="size-4" aria-hidden /> الإحاطة التنفيذية</Link> : null; })()}
          <Link href="/kpi" className="btn btn-outline"><LayoutGrid className="size-4" aria-hidden /> مؤشرات الأداء</Link>
          {studio && <Link href={`/studio/edit?id=${dash.id}`} className="btn btn-tonal"><Pencil className="size-4" aria-hidden /> تعديل اللوحة</Link>}
        </div>
      </div>
      <DashboardView dashboardId={dash.id} layout={dash.layout} />
    </div>
  );
}
