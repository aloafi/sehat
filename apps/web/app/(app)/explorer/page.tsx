"use client";
import { DatasetOptions } from "@/components/dataset-options";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Brain, BrainCircuit, Columns3, PencilLine, Plus, Table2, Trash2, Wand2, X } from "lucide-react";
import { api } from "@/lib/api";
import type { DatasetFull, DatasetMeta, DsColumn } from "@/lib/types";
import { profileDataset } from "@/lib/cortex/profile";
import { Alert, Empty, PageHeader, Sheet, Skeleton, SyntheticBanner } from "@/components/ui";
import { DataGrid } from "@/components/explorer/grid";
import { AddColumn, type NewColumn } from "@/components/explorer/add-column";
import { parseNumber } from "@/lib/clean";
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
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [addCol, setAddCol] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; body: string; ops: unknown[]; danger?: boolean } | null>(null);
  const [renameTo, setRenameTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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

  /** Sends edits to the server (validated, audited), then reloads the stored data so every chart recomputes. */
  async function run(ops: unknown[], done: string) {
    if (!ds) return;
    setBusy(true); setError(null);
    try {
      const r = await api.editDataset(ds.id, ops);
      const fresh = await api.dataset(ds.id);
      setDs(fresh); setPicked(new Set()); setConfirm(null); setAddCol(false); setRenameTo(null);
      setNotice(`${done}${r.flagged ? " · البيانات معتمدة سابقاً، فعُلّمت «عُدّلت بعد الاعتماد» حتى يراجعها معتمِد." : ""} الرسوم المرتبطة تُحدَّث تلقائياً.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function editCell(rowNo: number, col: string, raw: string) {
    const c = ds?.columns.find((x) => x.name === col);
    const t = raw.trim();
    const value = t === "" ? null : c?.type === "number" ? parseNumber(t) ?? t : t;
    run([{ k: "set_cell", row: rowNo, col, value }], "حُفظت الخلية.");
  }
  function addColumn(n: NewColumn) {
    run([{ k: "add_column", name: n.name, values: n.values, default: null, formula: n.formula }], `أُضيف العمود «${n.name}».`);
  }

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
            {ds && canEdit && <button className={`btn ${editing ? "btn-tonal" : "btn-outline"}`} onClick={() => { setEditing((x) => !x); setPicked(new Set()); }}><PencilLine className="size-4" aria-hidden /> {editing ? "إنهاء التعديل" : "تعديل البيانات"}</button>}
            {ds && <Link className="btn btn-tonal" href={`/brief?id=${ds.id}`}><BrainCircuit className="size-4" aria-hidden /> إحاطة تنفيذية</Link>}
            {ds && canBuild && <button className="btn btn-primary" onClick={() => setBuild(true)}><Wand2 className="size-4" aria-hidden /> ابنِ لوحة تلقائياً</button>}
          </>
        }
      />
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {list && list.length === 0 && <Empty icon={<Table2 className="size-8" />} title="لا توجد جداول بعد">ارفعي ملف Excel من صفحة «رفع البيانات».</Empty>}

      {ds && profile ? (
        <>
          {ds.synthetic && <SyntheticBanner />}
          {notice && <div className="mb-3"><Alert kind="success" onClose={() => setNotice(null)}>{notice}</Alert></div>}
          {ds.modified && <div className="mb-3"><Alert kind="info">عُدّلت هذه البيانات بعد اعتمادها، وما زالت ظاهرة في اللوحات. يراجع التعديل معتمِد غير الذي عدّلها من صفحة «البيانات».</Alert></div>}
          {editing && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-primary/40 bg-primary-container/30 p-3 text-sm">
              <span className="font-medium">وضع التعديل</span>
              <span className="text-xs text-muted">انقري مرتين على أي خلية لتعديلها · حدّدي صفوفاً لحذفها · اختاري عموداً من رأس الجدول لإعادة تسميته أو حذفه</span>
              <span className="flex-1" />
              <button className="btn btn-primary min-h-9 px-3" onClick={() => setAddCol(true)} disabled={busy}><Plus className="size-4" aria-hidden /> إضافة عمود</button>
              {col && (
                <>
                  <button className="btn btn-outline min-h-9 px-3" onClick={() => setRenameTo(col)} disabled={busy}><Columns3 className="size-4" aria-hidden /> إعادة تسمية «{col}»</button>
                  <button className="btn btn-danger min-h-9 px-3" disabled={busy}
                    onClick={() => setConfirm({ title: `حذف العمود «${col}»`, body: "يُزال العمود في إصدار جديد من البيانات. الإصدار الحالي يبقى محفوظاً ويمكن تفعيله من «السجل» في صفحة البيانات. الرسوم التي تعتمد عليه ستطلب اختيار عمود آخر.", ops: [{ k: "delete_column", col }], danger: true })}>
                    <Trash2 className="size-4" aria-hidden /> حذف العمود
                  </button>
                </>
              )}
              {picked.size > 0 && (
                <>
                  <button className="btn btn-danger min-h-9 px-3" disabled={busy}
                    onClick={() => setConfirm({ title: `حذف ${picked.size} صف`, body: `تُزال الصفوف المحددة (${picked.size}) في إصدار جديد. الإصدار الحالي يبقى محفوظاً ويمكن تفعيله من «السجل» في صفحة البيانات.`, ops: [{ k: "delete_rows", rows: [...picked] }], danger: true })}>
                    <Trash2 className="size-4" aria-hidden /> حذف الصفوف المحددة (<span className="num">{picked.size}</span>)
                  </button>
                  <button className="btn btn-outline min-h-9 px-3" onClick={() => setPicked(new Set())}><X className="size-4" aria-hidden /> إلغاء التحديد</button>
                </>
              )}
            </div>
          )}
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
              <DataGrid rows={ds.rows} columns={profile.columns} selected={col ?? undefined} onSelect={setCol}
                edit={editing ? {
                  rowNos: ds.row_nos ?? ds.rows.map((_, i) => i + 1), picked,
                  onPick: (ns, on) => setPicked((p) => { const n = new Set(p); ns.forEach((x) => (on ? n.add(x) : n.delete(x))); return n; }),
                  onCell: editCell,
                } : undefined} />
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
          <Sheet open={addCol} onClose={() => setAddCol(false)} title="إضافة عمود">
            {addCol && <AddColumn rows={ds.rows} rowNos={ds.row_nos ?? ds.rows.map((_, i) => i + 1)} columns={ds.columns} onAdd={addColumn} onCancel={() => setAddCol(false)} busy={busy} />}
          </Sheet>
          <Sheet open={renameTo !== null} onClose={() => setRenameTo(null)} title={`إعادة تسمية «${col ?? ""}»`}>
            {renameTo !== null && col && (
              <div className="flex flex-col gap-3">
                <input className="field" value={renameTo} onChange={(e) => setRenameTo(e.target.value)} maxLength={60} autoFocus aria-label="الاسم الجديد" />
                <p className="text-xs text-muted">تتغير التسمية في البيانات نفسها. الرسوم التي تستخدم الاسم القديم ستطلب اختيار العمود من جديد.</p>
                <div className="flex gap-2">
                  <button className="btn btn-outline flex-1" onClick={() => setRenameTo(null)} disabled={busy}>إلغاء</button>
                  <button className="btn btn-primary flex-1" disabled={busy || !renameTo.trim() || renameTo.trim() === col}
                    onClick={() => { const to = renameTo.trim(); run([{ k: "rename_column", col, to }], `أُعيدت تسمية العمود إلى «${to}».`).then(() => setCol(to)); }}>حفظ</button>
                </div>
              </div>
            )}
          </Sheet>
          <Sheet open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ""}>
            {confirm && (
              <div className="flex flex-col gap-4">
                <p className="text-sm">{confirm.body}</p>
                <p className="text-xs text-muted">يُسجَّل التعديل في سجل التدقيق باسمك.</p>
                <div className="flex gap-2">
                  <button className="btn btn-outline flex-1" onClick={() => setConfirm(null)} disabled={busy}>إلغاء</button>
                  <button className={`btn flex-1 ${confirm.danger ? "btn-danger" : "btn-primary"}`} disabled={busy} onClick={() => run(confirm.ops, "حُفظ إصدار جديد بدون العناصر المحذوفة؛ السابق محفوظ.")}>{busy ? "جارٍ…" : "تأكيد"}</button>
                </div>
              </div>
            )}
          </Sheet>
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
