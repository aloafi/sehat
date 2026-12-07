"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, BrainCircuit, ChevronDown, ChevronLeft, Database, FileSpreadsheet, Folder, FolderInput, FolderPlus, GripVertical, History, Pencil, Plus, Search, Table2, Undo2, Wand2 } from "lucide-react";
import { api } from "@/lib/api";
import type { DatasetMeta } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { Alert, Empty, PageHeader, Sheet, Skeleton } from "@/components/ui";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { qk } from "@/components/query";

const statusMeta: Record<DatasetMeta["status"], { label: string; cls: string }> = {
  submitted: { label: "بانتظار الاعتماد", cls: "bg-warn-bg text-warn" },
  published: { label: "منشورة", cls: "bg-good-bg text-good" },
  rejected: { label: "مرفوضة", cls: "bg-bad-bg text-bad" },
};
const typeName: Record<string, string> = { number: "رقم", date: "تاريخ", category: "تصنيف", text: "نص", empty: "فارغ" };

export default function DataList() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const datasets = useQuery({ queryKey: qk.datasets, queryFn: () => api.datasets() });
  const list = datasets.data ?? null;
  const setList = (f: (l: DatasetMeta[] | null) => DatasetMeta[] | null) => qc.setQueryData<DatasetMeta[]>(qk.datasets, (old) => f(old ?? null) ?? undefined);
  const [error, setError] = useState<string | null>(datasets.error ? (datasets.error as Error).message : null);
  const [ok, setOk] = useState<string | null>(null);
  const [review, setReview] = useState<{ d: DatasetMeta; decision: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [move, setMove] = useState<{ d: DatasetMeta; name: string; folder: string; fresh: string } | null>(null);
  const [folderEdit, setFolderEdit] = useState<{ from: string; to: string } | null>(null);
  const [delAsk, setDelAsk] = useState(false);
  // drag & drop between folders; empty folders live here until a table is moved into them
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [extra, setExtra] = useState<string[]>([]);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; from: string; name: string } | null>(null);
  const [archive, setArchive] = useState<Awaited<ReturnType<typeof api.archive>> | null>(null);
  const [versions, setVersions] = useState<Awaited<ReturnType<typeof api.datasetVersions>> | null>(null);
  const [hist, setHist] = useState<{ d: DatasetMeta; items: Awaited<ReturnType<typeof api.datasetHistory>> | null } | null>(null);
  const canOrganize = !!me && me.roles.some((r) => ["report_editor", "data_steward", "platform_admin"].includes(r));

  // One folder per workbook (or wherever someone moved it); folders and tables sorted by name.
  const folders = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const m = new Map<string, DatasetMeta[]>();
    for (const d of list ?? []) {
      const f = d.folder || "عام";
      if (needle && ![d.name, f, d.file ?? "", d.sheet ?? ""].some((x) => x.toLowerCase().includes(needle))) continue;
      m.set(f, [...(m.get(f) ?? []), d]);
    }
    if (!needle) for (const f of extra) if (!m.has(f)) m.set(f, []);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ar")).map(([f, ds]) => [f, ds.sort((x, y) => x.name.localeCompare(y.name, "ar"))] as const);
  }, [list, q, extra]);

  /** Moves a table to another folder at once (optimistic), then saves; the move can be undone. */
  async function moveTo(id: string, folder: string, quiet = false) {
    const d = list?.find((x) => x.id === id);
    if (!d || (d.folder || "عام") === folder) return;
    const from = d.folder || "عام";
    setList((l) => l?.map((x) => (x.id === id ? { ...x, folder } : x)) ?? l);
    try {
      await api.organizeDataset(id, { folder });
      setExtra((e) => e.filter((f) => f !== folder));
      if (!quiet) { setUndo({ id, from, name: d.name }); setOk(`نُقل «${d.name}» إلى «${folder}».`); }
    } catch (e) { setError((e as Error).message); load(); }
  }
  async function openArchive() {
    try { setArchive(await api.archive()); } catch (e) { setError((e as Error).message); }
  }
  async function restore(kind: "dataset" | "dashboard", id: string, name: string) {
    setBusy(true);
    try {
      await (kind === "dataset" ? api.restoreDataset(id) : api.restoreDashboard(id));
      setOk(`استُرجعت «${name}».`); setArchive(await api.archive()); load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function restoreVersion(d: DatasetMeta, v: number) {
    setBusy(true);
    try { const r = await api.restoreDatasetVersion(d.id, v); setOk(`فُعّل الإصدار ${v} من «${d.name}» كإصدار جديد (${r.version}). كل الإصدارات السابقة محفوظة.`); setVersions(await api.datasetVersions(d.id)); load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function openHistory(d: DatasetMeta) {
    setVersions(null); api.datasetVersions(d.id).then(setVersions).catch(() => setVersions([]));
    setHist({ d, items: null });
    try { setHist({ d, items: await api.datasetHistory(d.id) }); } catch (e) { setError((e as Error).message); setHist(null); }
  }

  async function saveMove() {
    if (!move) return;
    setBusy(true);
    try {
      const folder = move.fresh.trim() || move.folder;
      await api.organizeDataset(move.d.id, { name: move.name.trim() !== move.d.name ? move.name.trim() : undefined, folder: folder !== move.d.folder ? folder : undefined });
      setOk("حُفظ التنظيم.");
      setMove(null);
      load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function approveFolder(folder: string, ids: string[]) {
    setBusy(true);
    try {
      const r = await api.reviewDatasets(ids, "approve", null);
      setOk(`اعتُمدت ${r.done} مجموعة بيانات في «${folder}»${r.skipped ? ` (تُخطّي ${r.skipped})` : ""}.`);
      load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function acceptEdit(d: DatasetMeta) {
    setBusy(true);
    try { await api.acceptDatasetEdit(d.id); setOk(`اعتُمد تعديل «${d.name}».`); load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function removeDataset() {
    if (!move) return;
    setBusy(true);
    try { await api.deleteDataset(move.d.id); setOk(`أُرشفت «${move.d.name}». تجدينها في «الأرشيف» ويمكن استرجاعها.`); setMove(null); setDelAsk(false); load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function saveFolder() {
    if (!folderEdit) return;
    setBusy(true);
    try {
      const r = await api.renameFolder(folderEdit.from, folderEdit.to.trim());
      setOk(`أُعيدت تسمية المجلد (${r.moved} جدول).`);
      setFolderEdit(null);
      load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const load = useCallback(() => { qc.invalidateQueries({ queryKey: qk.datasets }); }, [qc]);

  async function decide() {
    if (!review) return;
    setBusy(true);
    try {
      await api.reviewDataset(review.d.id, review.decision, note.trim() || null);
      setOk(review.decision === "approve" ? "اعتُمدت البيانات ونُشرت للتنفيذيين." : "رُفضت البيانات وسُجّل السبب.");
      setReview(null);
      setNote("");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="البيانات"
        subtitle="ارفعي ملف Excel، ونظّفيه، ثم ابني منه لوحة بضغطة واحدة"
        actions={me && can.upload(me.roles) ? <Link href="/upload" className="btn btn-primary"><Plus className="size-4" aria-hidden /> رفع ملف</Link> : undefined}
      />
      {me && can.upload(me.roles) && (
        <ol className="mb-5 grid gap-2 sm:grid-cols-3">
          {[["1", "ارفعي الملف", "كل الأوراق والجداول تُقرأ وتُفصل تلقائياً"], ["2", "راجعي ونظّفي", "صحّحي الأعمدة والأرقام المكتوبة كنص والصفوف الزائدة"], ["3", "ابني اللوحة", "يحلل النظام البيانات ويختار أنسب الرسوم ويرتبها"]].map(([n, t, d]) => (
            <li key={n} className="flex items-start gap-3 rounded-2xl bg-surface-2 p-4">
              <span className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-on-primary">{n}</span>
              <span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted">{d}</span></span>
            </li>
          ))}
        </ol>
      )}
      {(error ?? (datasets.error as Error | null)?.message) && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error ?? (datasets.error as Error).message}</Alert></div>}
      {ok && (
        <div className="sticky top-2 z-20 mb-4">
          <Alert kind="success" onClose={() => { setOk(null); setUndo(null); }}>
            {ok}
            {undo && <button className="ms-2 inline-flex items-center gap-1 font-semibold underline" onClick={() => { const u = undo; setUndo(null); setOk(null); moveTo(u.id, u.from, true).then(() => setOk(`أُعيد «${u.name}» إلى «${u.from}».`)); }}><Undo2 className="size-3.5" aria-hidden /> تراجع</button>}
          </Alert>
        </div>
      )}

      {list && list.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input className="field w-full pr-9" placeholder="ابحثي باسم الجدول أو الملف أو المجلد" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
          </div>
          <span className="text-xs text-muted"><span className="num">{folders.length}</span> مجلد · <span className="num">{list.length}</span> جدول</span>
          <span className="flex-1" />
          {canOrganize && <button className="btn btn-outline min-h-10 px-3 text-sm" onClick={() => setNewFolder("")}><FolderPlus className="size-4" aria-hidden /> مجلد جديد</button>}
          <button className="btn btn-outline min-h-10 px-3 text-sm" onClick={openArchive}><Archive className="size-4" aria-hidden /> الأرشيف</button>
          {canOrganize && <span className="hidden text-xs text-muted lg:inline">اسحبي أي جدول وأفلتيه على مجلد لنقله</span>}
        </div>
      )}

      {!list ? (
        <div className="grid gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : list.length === 0 ? (
        <Empty icon={<Database className="size-8" />} title="لا توجد بيانات بعد">ارفعي أول ملف Excel، وسيُنشأ له مجلد باسمه.</Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {folders.map(([f, items], fi) => (
            <details key={f} open={fi < 4 || !!q || items.length === 0 || over === f} className={`card overflow-hidden transition-[box-shadow,background-color] ${over === f ? "bg-primary-container/40 ring-2 ring-primary" : drag ? "ring-1 ring-dashed ring-outline-strong" : ""}`}
              onDragOver={(e) => { if (drag) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== f) setOver(f); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === f ? null : o)); }}
              onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/x-dataset") || drag; setOver(null); setDrag(null); if (id) moveTo(id, f); }}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5">
                <Folder className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{f}</span>
                  <span className="block text-xs text-muted">{items.length === 0 ? "مجلد جديد فارغ" : <><span className="num">{items.length}</span> {items.length === 1 ? "جدول" : "جداول"}</>}{items.some((d) => d.status === "submitted") ? ` · ${items.filter((d) => d.status === "submitted").length} بانتظار الاعتماد` : ""}</span>
                </span>
                {items.some((d) => d.can_review) && (
                  <button className="btn btn-primary min-h-8 px-3 text-xs" disabled={busy}
                    onClick={(e) => { e.preventDefault(); approveFolder(f, items.filter((d) => d.can_review).map((d) => d.id)); }}>
                    اعتماد الكل (<span className="num">{items.filter((d) => d.can_review).length}</span>)
                  </button>
                )}
                {canOrganize && (
                  <button className="btn btn-outline min-h-8 px-3 text-xs" onClick={(e) => { e.preventDefault(); setFolderEdit({ from: f, to: f }); }}>
                    <Pencil className="size-3.5" aria-hidden /> <span className="hidden sm:inline">إعادة تسمية</span>
                  </button>
                )}
                <ChevronDown className="size-4 text-muted" aria-hidden />
              </summary>
              {items.length === 0 && (
                <p className="border-t border-dashed border-outline-strong px-5 py-6 text-center text-sm text-muted">{drag ? "أفلتي الجدول هنا" : "اسحبي جدولاً إلى هذا المجلد، أو اختاريه من «تنظيم». يُحفظ المجلد عند نقل أول جدول إليه."}</p>
              )}
              <ul className="divide-y divide-outline border-t border-outline">
                {items.map((d) => (
                  <li key={d.id} draggable={canOrganize}
                    onDragStart={(e) => { e.dataTransfer.setData("text/x-dataset", d.id); e.dataTransfer.effectAllowed = "move"; setDrag(d.id); }}
                    onDragEnd={() => { setDrag(null); setOver(null); }}
                    className={`flex flex-col gap-3 px-4 py-3 sm:px-5 lg:flex-row lg:items-center ${canOrganize ? "lg:cursor-grab" : ""} ${drag === d.id ? "opacity-40" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canOrganize && <GripVertical className="hidden size-4 shrink-0 text-outline-strong lg:block" aria-hidden />}
                        <FileSpreadsheet className="size-4 shrink-0 text-good" aria-hidden />
                        <p className="font-medium leading-snug">{d.name}</p>
                        <span className={`chip ${statusMeta[d.status].cls}`}>{statusMeta[d.status].label}</span>
                        {d.synthetic && <span className="chip bg-surface-2 text-muted">تجريبية</span>}
                        {d.modified && <span className="chip bg-warn-bg text-warn" title={d.edited_by ? `عدّلها ${d.edited_by}` : undefined}>عُدّلت بعد الاعتماد</span>}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {d.sheet && <>الورقة «{d.sheet}» · </>}
                        <span className="num">{d.rows.toLocaleString("en-US")}</span> صف · <span className="num">{d.columns.length}</span> عمود
                        {d.file && <> · الملف <span dir="auto">{d.file}</span></>} · {d.created_by} · {fmtDateTime(d.created_at)}
                      </p>
                      <p className="mt-1 truncate text-xs text-muted">{d.columns.slice(0, 6).map((c) => `${c.name} (${typeName[c.type] ?? c.type})`).join(" · ")}{d.columns.length > 6 ? ` · +${d.columns.length - 6}` : ""}</p>
                      {d.note && d.status === "rejected" && <p className="mt-1 text-xs text-bad">{d.note}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {d.status !== "rejected" && me && can.studio(me.roles) && (
                        <Link href={`/explorer?id=${d.id}&build=1`} className="btn btn-primary min-h-9 px-3 text-sm"><Wand2 className="size-4" aria-hidden /> ابنِ لوحة</Link>
                      )}
                      {d.status !== "rejected" && <Link href={`/explorer?id=${d.id}`} className="btn btn-tonal min-h-9 px-3 text-sm"><Table2 className="size-4" aria-hidden /> استكشاف</Link>}
                      {d.status !== "rejected" && d.rows > 0 && <Link href={`/brief?id=${d.id}`} className="btn btn-outline min-h-9 px-3 text-sm" title="إحاطة تنفيذية"><BrainCircuit className="size-4" aria-hidden /> <span className="sr-only sm:not-sr-only">إحاطة</span></Link>}
                      {d.status !== "rejected" && <Link href={`/data/view?id=${d.id}`} className="btn btn-outline min-h-9 px-3 text-sm">عرض <ChevronLeft className="size-4" aria-hidden /></Link>}
                      <button className="btn btn-outline min-h-9 px-3 text-sm" onClick={() => openHistory(d)} title="سجل التغييرات"><History className="size-4" aria-hidden /> <span className="sr-only sm:not-sr-only">السجل</span></button>
                      {(canOrganize || d.can_delete) && <button className="btn btn-outline min-h-9 px-3 text-sm" onClick={() => setMove({ d, name: d.name, folder: d.folder, fresh: "" })}><FolderInput className="size-4" aria-hidden /> <span className="sr-only sm:not-sr-only">تنظيم</span></button>}
                      {d.can_accept_edit && <button className="btn btn-primary min-h-9 px-3 text-sm" disabled={busy} onClick={() => acceptEdit(d)}>اعتماد التعديل</button>}
                      {d.can_review && (
                        <>
                          <button className="btn btn-danger min-h-9 px-3 text-sm" onClick={() => setReview({ d, decision: "reject" })}>رفض</button>
                          <button className="btn btn-primary min-h-9 px-3 text-sm" onClick={() => setReview({ d, decision: "approve" })}>اعتماد</button>
                        </>
                      )}
                      {d.status === "submitted" && !d.can_review && <span className="text-xs text-muted">بانتظار اعتماد معتمِد</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ))}
          {folders.length === 0 && <p className="text-sm text-muted">لا نتائج لـ«{q}».</p>}
        </div>
      )}

      <Sheet open={!!move} onClose={() => { setMove(null); setDelAsk(false); }} title="تنظيم الجدول">
        {move && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">الاسم
              <input className="field" value={move.name} onChange={(e) => setMove({ ...move, name: e.target.value })} maxLength={120} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">المجلد
              <select className="field" value={move.fresh ? "__new" : move.folder} onChange={(e) => setMove({ ...move, folder: e.target.value === "__new" ? move.folder : e.target.value, fresh: e.target.value === "__new" ? " " : "" })}>
                {folders.map(([f]) => <option key={f} value={f}>{f}</option>)}
                <option value="__new">+ مجلد جديد…</option>
              </select>
            </label>
            {move.fresh && <input className="field" placeholder="اسم المجلد الجديد" value={move.fresh.trim() ? move.fresh : ""} onChange={(e) => setMove({ ...move, fresh: e.target.value || " " })} maxLength={120} autoFocus />}
            <p className="text-xs text-muted">يغيّر الاسم والمكان فقط؛ البيانات وحالة الاعتماد لا تتغير. لتعديل الصفوف والأعمدة افتحي «استكشاف» ثم «تعديل البيانات».</p>
            <div className="flex gap-2">
              <button className="btn btn-outline flex-1" onClick={() => setMove(null)} disabled={busy}>إلغاء</button>
              <button className="btn btn-primary flex-1" disabled={busy || !move.name.trim() || (!!move.fresh && !move.fresh.trim())} onClick={saveMove}>{busy ? "جارٍ…" : "حفظ"}</button>
            </div>
            {move.d.can_delete && (
              <div className="rounded-2xl border border-bad/40 p-3">
                {!delAsk ? (
                  <button className="btn btn-danger w-full" onClick={() => setDelAsk(true)}><Archive className="size-4" aria-hidden /> أرشفة مجموعة البيانات</button>
                ) : (
                  <div className="flex flex-col gap-2 text-sm">
                    <p>أرشفة «{move.d.name}»؟ تختفي من القوائم واللوحات، وتبقى محفوظة كاملة في «الأرشيف» ويمكن استرجاعها.</p>
                    <div className="flex gap-2">
                      <button className="btn btn-outline flex-1" onClick={() => setDelAsk(false)} disabled={busy}>تراجع</button>
                      <button className="btn btn-danger flex-1" onClick={removeDataset} disabled={busy}>{busy ? "جارٍ…" : "أرشفة"}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={newFolder !== null} onClose={() => setNewFolder(null)} title="مجلد جديد">
        {newFolder !== null && (
          <div className="flex flex-col gap-4">
            <input className="field" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} maxLength={120} autoFocus placeholder="مثال: تقارير الطوارئ 2026" aria-label="اسم المجلد"
              onKeyDown={(e) => { if (e.key === "Enter" && newFolder.trim()) { setExtra((x) => [...new Set([...x, newFolder.trim()])]); setNewFolder(null); } }} />
            {folders.some(([f]) => f === newFolder.trim()) && <p className="text-xs text-warn">يوجد مجلد بهذا الاسم.</p>}
            <p className="text-xs text-muted">يظهر المجلد فوراً في القائمة؛ اسحبي إليه الجداول أو انقليها من «تنظيم».</p>
            <div className="flex gap-2">
              <button className="btn btn-outline flex-1" onClick={() => setNewFolder(null)}>إلغاء</button>
              <button className="btn btn-primary flex-1" disabled={!newFolder.trim() || folders.some(([f]) => f === newFolder.trim())} onClick={() => { setExtra((x) => [...new Set([...x, newFolder.trim()])]); setNewFolder(null); }}>إنشاء</button>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={!!archive} onClose={() => setArchive(null)} title="الأرشيف">
        {archive && (archive.datasets.length + archive.dashboards.length === 0 ? <p className="text-sm text-muted">الأرشيف فارغ.</p> : (
          <ul className="grid gap-2">
            {[...archive.datasets.map((d) => ({ kind: "dataset" as const, id: d.id, name: d.name, at: d.archived_at, by: d.archived_by, can: d.can_restore })),
              ...archive.dashboards.map((d) => ({ kind: "dashboard" as const, id: d.id, name: d.title, at: d.archived_at, by: d.archived_by, can: d.can_restore }))].map((x) => (
              <li key={x.id} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{x.name}</span><span className="text-xs text-muted">{x.kind === "dataset" ? "مجموعة بيانات" : "لوحة"} · {x.by ?? "—"} · {fmtDateTime(x.at)}</span></span>
                {x.can && <button className="btn btn-outline min-h-8 px-2 text-xs" disabled={busy} onClick={() => restore(x.kind, x.id, x.name)}><ArchiveRestore className="size-3.5" aria-hidden /> استرجاع</button>}
              </li>
            ))}
          </ul>
        ))}
        <p className="mt-3 text-[11px] text-muted">لا شيء يُحذف نهائياً من هنا. الحذف الفعلي عملية منفصلة تحتاج مسؤولَين وتحققاً بالعامل الثاني.</p>
      </Sheet>

      <Sheet open={!!hist} onClose={() => setHist(null)} title={`سجل «${hist?.d.name ?? ""}»`}>
        {hist && (hist.items === null ? <div className="grid gap-2">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-14" />)}</div> : hist.items.length === 0 ? <p className="text-sm text-muted">لا توجد أحداث مسجلة.</p> : (
          <ol className="relative ms-2 border-s-2 border-outline ps-5">
            {hist.items.map((h, k) => {
              const m = HISTORY[h.action] ?? { label: h.action, cls: "bg-surface-3" };
              return (
                <li key={k} className="relative pb-4 last:pb-0">
                  <span className={`absolute -start-[1.72rem] top-1 size-3 rounded-full ring-4 ring-surface-1 ${m.cls}`} aria-hidden />
                  <p className="text-sm font-medium">{m.label}</p>
                  <p className="text-xs text-muted">{h.actor} · {fmtDateTime(h.at)}</p>
                  {describeHistory(h) && <p className="mt-1 text-xs">{describeHistory(h)}</p>}
                </li>
              );
            })}
          </ol>
        ))}
        {hist && versions && versions.length > 0 && (
          <div className="mt-5 border-t border-outline pt-4">
            <p className="mb-2 text-sm font-semibold">الإصدارات</p>
            <ul className="grid gap-1.5">
              {versions.map((v) => (
                <li key={v.version} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs">
                  <span className="num font-bold">v{v.version}</span>
                  <span className="text-muted"><span className="num">{v.rows}</span> صف · <span className="num">{v.columns}</span> عمود · {fmtDateTime(v.at)}</span>
                  <span className="flex-1" />
                  {v.current ? <span className="chip bg-good-bg text-good">الحالي</span>
                    : canOrganize && <button className="btn btn-outline min-h-8 px-2 text-xs" disabled={busy} onClick={() => restoreVersion(hist.d, v.version)}><ArchiveRestore className="size-3.5" aria-hidden /> تفعيل</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-4 text-[11px] text-muted">من سجل التدقيق المتسلسل؛ لا يمكن تعديله أو حذفه.</p>
      </Sheet>

      <Sheet open={!!folderEdit} onClose={() => setFolderEdit(null)} title="إعادة تسمية المجلد">
        {folderEdit && (
          <div className="flex flex-col gap-4">
            <input className="field" value={folderEdit.to} onChange={(e) => setFolderEdit({ ...folderEdit, to: e.target.value })} maxLength={120} autoFocus aria-label="اسم المجلد" />
            <p className="text-xs text-muted">تنتقل كل جداول «{folderEdit.from}» إلى الاسم الجديد. إن كان الاسم لمجلد موجود فتُدمج فيه.</p>
            <div className="flex gap-2">
              <button className="btn btn-outline flex-1" onClick={() => setFolderEdit(null)} disabled={busy}>إلغاء</button>
              <button className="btn btn-primary flex-1" disabled={busy || !folderEdit.to.trim() || folderEdit.to.trim() === folderEdit.from} onClick={saveFolder}>{busy ? "جارٍ…" : "حفظ"}</button>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={!!review} onClose={() => { setReview(null); setNote(""); }} title={review?.decision === "approve" ? "اعتماد ونشر البيانات" : "رفض البيانات"}>
        {review && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">«{review.d.name}» · <span className="num">{review.d.rows}</span> صف · رفعها {review.d.created_by}</p>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {review.decision === "reject" ? "سبب الرفض (مطلوب)" : "ملاحظة (اختياري)"}
              <textarea className="field min-h-24" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
            </label>
            <div className="flex gap-2">
              <button className="btn btn-outline flex-1" onClick={() => { setReview(null); setNote(""); }} disabled={busy}>إلغاء</button>
              <button className={`btn flex-1 ${review.decision === "approve" ? "btn-primary" : "btn-danger"}`} onClick={decide}
                disabled={busy || (review.decision === "reject" && !note.trim())}>
                {busy ? "جارٍ…" : review.decision === "approve" ? "اعتماد ونشر" : "تأكيد الرفض"}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

const HISTORY: Record<string, { label: string; cls: string }> = {
  "dataset.submitted": { label: "رُفعت البيانات", cls: "bg-primary" },
  "dataset.published": { label: "اعتُمدت ونُشرت", cls: "bg-good" },
  "dataset.rejected": { label: "رُفضت", cls: "bg-bad" },
  "dataset.edited": { label: "عُدّلت البيانات", cls: "bg-warn" },
  "dataset.edit_accepted": { label: "اعتُمد التعديل", cls: "bg-good" },
  "dataset.organized": { label: "نُقلت أو أعيدت تسميتها", cls: "bg-primary" },
  "dataset.column_corrected": { label: "صُحّح تفسير عمود", cls: "bg-outline-strong" },
};
const OP_AR: Record<string, string> = { set_cell: "تعديل خلية", delete_rows: "حذف صفوف", add_column: "إضافة عمود", delete_column: "حذف عمود", rename_column: "إعادة تسمية عمود" };

function describeHistory(h: { action: string; detail: Record<string, unknown> }): string {
  const d = h.detail ?? {};
  if (h.action === "dataset.edited" && Array.isArray(d.ops)) {
    return (d.ops as { k: string; col?: string; to?: string; count?: number }[]).slice(0, 6).map((o) =>
      `${OP_AR[o.k] ?? o.k}${o.col ? ` «${o.col}»` : ""}${o.to ? ` ← «${o.to}»` : ""}${o.count ? ` (${o.count})` : ""}`).join(" · ") + (d.was_published ? " — بعد الاعتماد" : "");
  }
  if (h.action === "dataset.organized") {
    const f = (d.from ?? {}) as { name?: string; folder?: string }, t = (d.to ?? {}) as { name?: string; folder?: string };
    const parts: string[] = [];
    if (t.folder) parts.push(`المجلد: «${f.folder || "عام"}» ← «${t.folder}»`);
    if (t.name) parts.push(`الاسم: «${f.name}» ← «${t.name}»`);
    return parts.join(" · ");
  }
  if ((h.action === "dataset.published" || h.action === "dataset.edit_accepted") && d.self_approved) return "اعتماد ذاتي";
  if (h.action === "dataset.rejected" && d.note) return String(d.note);
  if (h.action === "dataset.column_corrected" && d.column) return `العمود «${String(d.column)}»`;
  if (h.action === "dataset.submitted" && d.rows) return `${Number(d.rows).toLocaleString("en-US")} صف`;
  return "";
}
