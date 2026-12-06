"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Home, LayoutDashboard, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { DashboardMeta } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, Empty, PageHeader, Skeleton } from "@/components/ui";

const status = {
  draft: { label: "مسودة", cls: "bg-surface-2 text-muted" },
  published: { label: "منشورة", cls: "bg-good-bg text-good" },
  changed: { label: "تعديلات غير منشورة", cls: "bg-warn-bg text-warn" },
};

export default function Studio() {
  const router = useRouter();
  const [list, setList] = useState<DashboardMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.dashboards().then(setList).catch((e) => setError(e.message));
  }, []);

  async function create() {
    setBusy(true);
    try {
      const id = await api.createDashboard("لوحة جديدة");
      router.push(`/studio/edit?id=${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="استوديو اللوحات"
        subtitle="ابني لوحات الرئيس التنفيذي بالسحب والإفلات، ثم أرسليها للنشر"
        actions={<button className="btn btn-primary" onClick={create} disabled={busy}><Plus className="size-4" aria-hidden /> لوحة جديدة</button>}
      />
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {!list ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : list.length === 0 ? (
        <Empty icon={<LayoutDashboard className="size-8" />} title="لا توجد لوحات بعد">أنشئي أول لوحة، ثم أضيفي إليها رسوماً من بياناتك.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((d) => (
            <li key={d.id}>
              <Link href={`/studio/edit?id=${d.id}`} className="card group flex h-full flex-col overflow-hidden transition hover:shadow-md">
                <div className="grid h-28 grid-cols-6 gap-1.5 bg-surface-2 p-3" aria-hidden>
                  {Array.from({ length: Math.min(d.widgets, 6) || 3 }).map((_, i) => (
                    <div key={i} className={`rounded-md bg-surface-1 ${i === 0 ? "col-span-6 h-5" : i < 3 ? "col-span-3" : "col-span-2"}`} />
                  ))}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium group-hover:text-primary">{d.title}</p>
                    {d.is_home && <span className="chip bg-primary-container text-on-primary-container"><Home className="size-3" aria-hidden /> الرئيسية</span>}
                  </div>
                  <p className="mt-1 text-xs text-muted"><span className="num">{d.widgets}</span> عنصر · عُدّلت {fmtDateTime(d.updated_at)}</p>
                  <span className={`chip mt-3 self-start ${status[d.status].cls}`}>{status[d.status].label}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
