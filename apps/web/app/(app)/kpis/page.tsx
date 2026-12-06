"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Kpi } from "@/lib/types";
import { fmtKpi } from "@/lib/format";
import { Alert, PageHeader, Skeleton } from "@/components/ui";

const unitName: Record<Kpi["unit"], string> = {
  percent: "نسبة مئوية",
  count: "عدد",
  days: "أيام",
  minutes: "دقائق",
  per_1000: "لكل 1000",
  score: "درجة",
};
const addName: Record<Kpi["additivity"], string> = {
  additive: "تجميعي",
  semi_additive: "شبه تجميعي",
  ratio: "نسبة",
  non_additive: "غير تجميعي",
};

export default function KpiRegistry() {
  const [kpis, setKpis] = useState<Kpi[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.kpis().then(setKpis).catch((e) => setError(e.message));
  }, []);

  const list = useMemo(
    () =>
      (kpis ?? []).filter((k) =>
        [k.code, k.name, k.category, k.owner, k.description].some((x) => x?.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [kpis, q],
  );

  return (
    <div>
      <PageHeader title="سجل المؤشرات" subtitle="التعريف المعتمد لكل مؤشر: طريقة الحساب، والمستهدف، والمالك، وقواعد التجميع" />
      {error && <Alert kind="error">{error}</Alert>}

      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input className="field pr-10" placeholder="ابحثي بالاسم أو الرمز أو المالك" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
      </div>

      {!kpis ? (
        <div className="grid gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-right text-xs text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">المؤشر</th>
                  <th className="px-4 py-3 font-semibold">الرمز</th>
                  <th className="px-4 py-3 font-semibold">طريقة الحساب</th>
                  <th className="px-4 py-3 font-semibold">النوع</th>
                  <th className="px-4 py-3 font-semibold">الاتجاه</th>
                  <th className="px-4 py-3 font-semibold">المستهدف</th>
                  <th className="px-4 py-3 font-semibold">المالك</th>
                </tr>
              </thead>
              <tbody>
                {list.map((k) => (
                  <tr key={k.code} className="border-t border-outline align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{k.name}</p>
                      <p className="text-xs text-muted">{k.category}</p>
                    </td>
                    <td className="px-4 py-3"><code className="num rounded bg-surface-2 px-1.5 py-0.5 text-xs">{k.code}</code></td>
                    <td className="max-w-xs px-4 py-3 text-muted">
                      {k.numerator ? <>{k.numerator} ÷ {k.denominator}</> : k.description}
                    </td>
                    <td className="px-4 py-3">{addName[k.additivity]}<p className="text-xs text-muted">{unitName[k.unit]}</p></td>
                    <td className="px-4 py-3">{k.direction === "higher_better" ? "الأعلى أفضل" : "الأقل أفضل"}</td>
                    <td className="num px-4 py-3 text-right">{k.target !== null ? fmtKpi(k, k.target) : "—"}</td>
                    <td className="px-4 py-3">{k.owner}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-3 md:hidden">
            {list.map((k) => (
              <div key={k.code} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{k.name}</p>
                    <p className="text-xs text-muted">{k.category}</p>
                  </div>
                  <code className="num rounded bg-surface-2 px-1.5 py-0.5 text-xs">{k.code}</code>
                </div>
                <p className="mt-2 text-sm text-muted">{k.numerator ? `${k.numerator} ÷ ${k.denominator}` : k.description}</p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-surface-2 p-2"><dt className="text-muted">النوع</dt><dd className="font-medium">{addName[k.additivity]} · {unitName[k.unit]}</dd></div>
                  <div className="rounded-xl bg-surface-2 p-2"><dt className="text-muted">المستهدف</dt><dd className="num text-right font-medium">{k.target !== null ? fmtKpi(k, k.target) : "—"}</dd></div>
                  <div className="rounded-xl bg-surface-2 p-2"><dt className="text-muted">الاتجاه</dt><dd className="font-medium">{k.direction === "higher_better" ? "الأعلى أفضل" : "الأقل أفضل"}</dd></div>
                  <div className="rounded-xl bg-surface-2 p-2"><dt className="text-muted">المالك</dt><dd className="font-medium">{k.owner}</dd></div>
                </dl>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
