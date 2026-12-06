"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown, ArrowRight, ArrowUp, Check, Copy, Eye, GripVertical, Heading, Home, Pencil, Plus, Send, Sparkles, Trash2, X,
} from "lucide-react";
import { AiError, api } from "@/lib/api";
import type { DatasetFull, DatasetMeta, Dashboard, Visual, Widget, WidgetSize } from "@/lib/types";
import { VISUAL_TYPES, defaultAgg, fallbackViz, visualProblem } from "@/lib/viz";
import { Alert, Sheet, Skeleton } from "@/components/ui";
import { DashboardView, WidgetCard, sizeClass, useDatasets } from "@/components/dashboard-view";
import { VisualChart } from "@/components/vizview";

const SIZES: { k: WidgetSize; label: string }[] = [
  { k: "s", label: "ربع" },
  { k: "m", label: "نصف" },
  { k: "l", label: "ثلثان" },
  { k: "full", label: "كامل" },
];
const uid = () => Math.random().toString(36).slice(2, 10);
const defaultSize = (v: Visual): WidgetSize => (v.type === "kpi" ? "s" : v.type === "heatmap" || v.type === "table" ? "full" : "m");

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Editor />
    </Suspense>
  );
}

function Editor() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [layout, setLayout] = useState<Widget[]>([]);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [version, setVersion] = useState(0);
  const [save, setSave] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [panel, setPanel] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<DatasetMeta[]>([]);
  const first = useRef(true);

  useEffect(() => {
    if (!id) return;
    api.dashboard(id, "edit").then((d) => {
      setDash(d); setLayout(d.layout); setTitle(d.title); setDesc(d.description ?? ""); setVersion(d.version ?? 1);
    }).catch((e) => setError(e.message));
    api.datasets().then((l) => setDatasets(l.filter((d) => d.status !== "rejected"))).catch(() => {});
  }, [id]);

  const data = useDatasets(layout.filter((w) => w.kind === "chart").map((w) => (w as { dataset_id: string }).dataset_id));

  // autosave (debounced)
  const persist = useCallback(async (l: Widget[], t: string, d: string, v: number) => {
    setSave("saving");
    try {
      const r = await api.saveDashboard(id, t, d, l, v);
      setVersion(r.version);
      setDash((x) => (x ? { ...x, status: r.status as Dashboard["status"] } : x));
      setSave("saved");
    } catch (e) {
      setSave("error");
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    if (!dash) return;
    if (first.current) { first.current = false; return; }
    setSave("dirty");
    const t = setTimeout(() => persist(layout, title, desc, version), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, title, desc]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    setLayout((l) => arrayMove(l, l.findIndex((w) => w.id === e.active.id), l.findIndex((w) => w.id === e.over!.id)));
  }
  const move = (wid: string, d: -1 | 1) => setLayout((l) => {
    const i = l.findIndex((w) => w.id === wid); const j = i + d;
    return j < 0 || j >= l.length ? l : arrayMove(l, i, j);
  });
  const update = (wid: string, patch: Partial<Widget>) => setLayout((l) => l.map((w) => (w.id === wid ? ({ ...w, ...patch } as Widget) : w)));
  const remove = (wid: string) => setLayout((l) => l.filter((w) => w.id !== wid));
  const duplicate = (wid: string) => setLayout((l) => {
    const i = l.findIndex((w) => w.id === wid);
    const c = { ...l[i], id: uid() } as Widget;
    return [...l.slice(0, i + 1), c, ...l.slice(i + 1)];
  });
  const addCharts = (dsId: string, visuals: Visual[]) => {
    setLayout((l) => [...l, ...visuals.map((v) => ({ id: uid(), kind: "chart" as const, dataset_id: dsId, size: defaultSize(v), visual: v }))]);
    setOk(`أُضيف ${visuals.length === 1 ? "رسم" : `${visuals.length} عناصر`} إلى اللوحة.`);
    setPanel(false);
  };
  const addSection = () => setLayout((l) => [...l, { id: uid(), kind: "section", title: "قسم جديد", size: "full" }]);

  async function publish() {
    setError(null);
    try {
      if (save !== "saved") await persist(layout, title, desc, version);
      await api.publishDashboard(id);
      setDash((x) => (x ? { ...x, status: "published" } : x));
      setOk("نُشرت اللوحة. يراها الرئيس التنفيذي الآن في الصفحة الرئيسية.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function makeHome() {
    try { await api.setHome(id); setDash((x) => (x ? { ...x, is_home: true } : x)); setOk("أصبحت هذه اللوحة الصفحة الرئيسية للرئيس التنفيذي."); }
    catch (e) { setError((e as Error).message); }
  }
  async function del() {
    if (!confirm("حذف هذه اللوحة نهائياً؟")) return;
    try { await api.deleteDashboard(id); router.replace("/studio"); } catch (e) { setError((e as Error).message); }
  }

  if (error && !dash) return <Alert kind="error">{error}</Alert>;
  if (!dash) return <div className="grid gap-4"><Skeleton className="h-12 w-80" /><Skeleton className="h-96" /></div>;

  const editW = layout.find((w) => w.id === editing);
  const saveLabel = { saved: "محفوظ", dirty: "تعديلات…", saving: "جارٍ الحفظ…", error: "لم يُحفظ" }[save];

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
      <div className="min-w-0">
        {/* Top bar */}
        <div className="mb-4 flex flex-col gap-3">
          <Link href="/studio" className="inline-flex items-center gap-1 self-start text-sm text-muted hover:text-ink"><ArrowRight className="size-4" aria-hidden /> الاستوديو</Link>
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0 flex-1">
              <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="عنوان اللوحة" maxLength={120}
                className="w-full rounded-lg bg-transparent px-1 text-[1.5rem] font-normal outline-none hover:bg-surface-2 focus:bg-surface-2 sm:text-[1.8rem]" />
              <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="وصف قصير يظهر تحت العنوان (اختياري)" aria-label="وصف اللوحة" maxLength={400}
                className="mt-1 w-full rounded-lg bg-transparent px-1 text-sm text-muted outline-none hover:bg-surface-2 focus:bg-surface-2" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip ${save === "error" ? "bg-bad-bg text-bad" : "bg-surface-2 text-muted"}`}>{save === "saved" && <Check className="size-3" aria-hidden />}{saveLabel}</span>
              <span className={`chip ${dash.status === "published" ? "bg-good-bg text-good" : dash.status === "changed" ? "bg-warn-bg text-warn" : "bg-surface-2 text-muted"}`}>
                {dash.status === "published" ? "منشورة" : dash.status === "changed" ? "تعديلات غير منشورة" : "مسودة"}
              </span>
              <button className={`btn ${preview ? "btn-tonal" : "btn-outline"}`} onClick={() => setPreview((p) => !p)}><Eye className="size-4" aria-hidden /> {preview ? "العودة للتحرير" : "معاينة"}</button>
              {dash.can_publish && (
                <button className="btn btn-primary" onClick={publish} disabled={layout.length === 0 || dash.status === "published"}>
                  <Send className="size-4 -scale-x-100" aria-hidden /> {dash.status === "draft" ? "نشر" : "نشر التعديلات"}
                </button>
              )}
              {dash.can_publish && dash.status !== "draft" && !dash.is_home && (
                <button className="btn btn-outline" onClick={makeHome}><Home className="size-4" aria-hidden /> جعلها الرئيسية</button>
              )}
              <button className="btn btn-outline text-bad" onClick={del} aria-label="حذف اللوحة"><Trash2 className="size-4" aria-hidden /></button>
            </div>
          </div>
          {!dash.can_publish && <p className="text-xs text-muted">التعديلات تُحفظ تلقائياً. ينشرها المعتمِد أو مسؤول المنصة للرئيس التنفيذي.</p>}
        </div>

        {error && <div className="mb-3"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}
        {ok && <div className="mb-3"><Alert kind="success" onClose={() => setOk(null)}>{ok}</Alert></div>}

        {preview ? (
          <DashboardView dashboardId={id} layout={layout} />
        ) : layout.length === 0 ? (
          <div className="card flex flex-col items-center border-2 border-dashed border-outline-strong px-6 py-16 text-center">
            <Sparkles className="size-8 text-primary" aria-hidden />
            <p className="mt-3 font-medium">اللوحة فارغة</p>
            <p className="mt-1 max-w-sm text-sm text-muted">اختاري مجموعة بيانات من لوحة «إضافة» ودعي الذكاء الاصطناعي يقترح أفضل الرسوم، ثم رتّبيها بالسحب.</p>
            <button className="btn btn-primary mt-5 lg:hidden" onClick={() => setPanel(true)}><Plus className="size-4" aria-hidden /> إضافة</button>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={layout.map((w) => w.id)} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-12 gap-4">
                {layout.map((w, i) => (
                  <SortableItem key={w.id} id={w.id} className={w.kind === "section" ? "col-span-12" : sizeClass[w.size]}>
                    {(handle) =>
                      w.kind === "section" ? (
                        <div className="flex items-center gap-2 rounded-xl border border-dashed border-outline-strong bg-surface-1 px-3 py-2">
                          {handle}
                          <Heading className="size-4 text-muted" aria-hidden />
                          <input value={w.title} onChange={(e) => update(w.id, { title: e.target.value })} aria-label="عنوان القسم"
                            className="min-w-0 flex-1 bg-transparent text-lg font-medium outline-none" />
                          <Tools onUp={() => move(w.id, -1)} onDown={() => move(w.id, 1)} first={i === 0} last={i === layout.length - 1} onDelete={() => remove(w.id)} />
                        </div>
                      ) : (
                        <WidgetCard dashboardId={id} widget={w} ds={data[w.dataset_id]} interactive={false}
                          toolbar={
                            <div className="flex w-full flex-wrap items-center gap-0.5">
                              {handle}
                              <span className="flex-1" />
                              <select value={w.size} onChange={(e) => update(w.id, { size: e.target.value as WidgetSize })} aria-label="حجم العنصر"
                                className="h-8 rounded-full bg-surface-2 px-2 text-xs text-ink">
                                {SIZES.map((s) => <option key={s.k} value={s.k}>{s.label}</option>)}
                              </select>
                              <IconBtn label="تعديل" onClick={() => setEditing(w.id)}><Pencil className="size-4" /></IconBtn>
                              <IconBtn label="نسخ" onClick={() => duplicate(w.id)}><Copy className="size-4" /></IconBtn>
                              <Tools onUp={() => move(w.id, -1)} onDown={() => move(w.id, 1)} first={i === 0} last={i === layout.length - 1} onDelete={() => remove(w.id)} />
                            </div>
                          }
                        />
                      )
                    }
                  </SortableItem>
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto scroll-thin">
          <AddPanel datasets={datasets} onAdd={addCharts} onSection={addSection} />
        </div>
      </aside>

      {!preview && (
        <button onClick={() => setPanel(true)} aria-label="إضافة عنصر"
          className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-4 z-30 flex h-14 items-center gap-2 rounded-2xl bg-primary-container px-5 font-medium text-on-primary-container shadow-lg lg:hidden">
          <Plus className="size-5" aria-hidden /> إضافة
        </button>
      )}
      <Sheet open={panel} onClose={() => setPanel(false)} title="إضافة إلى اللوحة">
        <AddPanel datasets={datasets} onAdd={addCharts} onSection={() => { addSection(); setPanel(false); }} />
      </Sheet>

      {editW && editW.kind === "chart" && (
        <WidgetEditor
          widget={editW}
          ds={data[editW.dataset_id]}
          onClose={() => setEditing(null)}
          onSave={(v) => { update(editW.id, { visual: v }); setEditing(null); }}
        />
      )}
    </div>
  );
}

function IconBtn({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} disabled={disabled}
      className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30">{children}</button>
  );
}

function Tools({ onUp, onDown, onDelete, first, last }: { onUp: () => void; onDown: () => void; onDelete: () => void; first: boolean; last: boolean }) {
  return (
    <>
      <IconBtn label="تحريك للأعلى" onClick={onUp} disabled={first}><ArrowUp className="size-4" /></IconBtn>
      <IconBtn label="تحريك للأسفل" onClick={onDown} disabled={last}><ArrowDown className="size-4" /></IconBtn>
      <IconBtn label="حذف" onClick={onDelete}><X className="size-4" /></IconBtn>
    </>
  );
}

function SortableItem({ id, className, children }: { id: string; className: string; children: (handle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label="اسحبي لإعادة الترتيب"
      className="flex size-8 cursor-grab touch-none items-center justify-center rounded-full text-muted hover:bg-surface-2 active:cursor-grabbing">
      <GripVertical className="size-4" />
    </button>
  );
  return (
    <div ref={setNodeRef} className={`${className} ${isDragging ? "z-20 opacity-80 shadow-xl" : ""}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}>
      {children(handle)}
    </div>
  );
}

function AddPanel({ datasets, onAdd, onSection }: { datasets: DatasetMeta[]; onAdd: (dsId: string, v: Visual[]) => void; onSection: () => void }) {
  const [dsId, setDsId] = useState("");
  const [ds, setDs] = useState<DatasetFull | null>(null);
  const [sugg, setSugg] = useState<Visual[] | null>(null);
  const [src, setSrc] = useState<"ai" | "auto" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setDs(null); setSugg(null); setNote(null);
    if (!dsId) return;
    api.dataset(dsId).then((d) => {
      setDs(d);
      if (d.viz?.visuals?.length) { setSugg(d.viz.visuals); setSrc(d.viz_source === "ai" ? "ai" : "auto"); }
      else { setSugg(fallbackViz(d.columns, d.name).visuals); setSrc("auto"); }
    }).catch((e) => setNote(e.message));
  }, [dsId]);

  async function askAi() {
    if (!ds) return;
    setBusy(true); setNote(null);
    try { const r = await api.aiViz(ds.id); setSugg(r.viz.visuals); setSrc("ai"); }
    catch (e) { setNote((e as AiError).code === "ai_not_configured" ? "الذكاء الاصطناعي غير مفعّل؛ تظهر اقتراحات تلقائية حسب أنواع الأعمدة." : (e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="card p-4">
        <p className="mb-2 text-sm font-medium">1. اختاري البيانات</p>
        <select className="field" value={dsId} onChange={(e) => setDsId(e.target.value)} aria-label="مجموعة البيانات">
          <option value="">— مجموعة بيانات —</option>
          {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}{d.status === "submitted" ? " (بانتظار الاعتماد)" : ""}</option>)}
        </select>
        <Link href="/upload" className="mt-2 inline-block text-xs text-primary hover:underline">رفع ملف Excel جديد</Link>
      </div>

      {dsId && (
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-medium">2. اختاري الرسوم</p>
            <button className="btn btn-tonal min-h-8 px-3 text-xs" onClick={askAi} disabled={busy || !ds}>
              <Sparkles className="size-3.5" aria-hidden /> {busy ? "يحلل…" : src === "ai" ? "اقتراح جديد" : "اقترح بالذكاء الاصطناعي"}
            </button>
          </div>
          {note && <p className="mb-2 text-xs text-muted">{note}</p>}
          {!sugg ? <Skeleton className="h-32" /> : (
            <>
              <p className="mb-2 text-xs text-muted">{src === "ai" ? "اختيار الذكاء الاصطناعي لأفضل عرض:" : "اقتراح تلقائي حسب أنواع الأعمدة:"}</p>
              <ul className="flex flex-col gap-1.5">
                {sugg.map((v, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-xl border border-outline p-2">
                    <span className="chip shrink-0 bg-surface-2 text-muted">{VISUAL_TYPES.find((t) => t.type === v.type)?.label}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{v.title}</p>
                      <p className="truncate text-[0.7rem] text-muted">{v.why}</p>
                    </div>
                    <button onClick={() => onAdd(dsId, [v])} aria-label={`إضافة ${v.title}`} className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"><Plus className="size-4" /></button>
                  </li>
                ))}
              </ul>
              <button className="btn btn-primary mt-3 w-full" onClick={() => onAdd(dsId, sugg)}>إضافة الكل ({sugg.length})</button>
              <button className="btn btn-outline mt-2 w-full" onClick={() => ds && onAdd(dsId, [{ type: "bar", title: "رسم جديد", x: ds.columns.find((c) => c.type === "category")?.name, y: ds.columns.find((c) => c.type === "number")?.name, agg: defaultAgg(ds.columns.find((c) => c.type === "number")?.name), sort: "desc", why: "رسم يدوي" }])}>
                رسم يدوي فارغ
              </button>
            </>
          )}
        </div>
      )}

      <button className="btn btn-outline" onClick={onSection}><Heading className="size-4" aria-hidden /> إضافة عنوان قسم</button>
    </div>
  );
}

function WidgetEditor({ widget, ds, onClose, onSave }: {
  widget: Extract<Widget, { kind: "chart" }>; ds: DatasetFull | { error: string } | undefined; onClose: () => void; onSave: (v: Visual) => void;
}) {
  const [v, setV] = useState<Visual>(widget.visual);
  const cols = ds && !("error" in ds) ? ds.columns : [];
  const problem = useMemo(() => (cols.length ? visualProblem(v, cols) : null), [v, cols]);
  const set = (p: Partial<Visual>) => setV((x) => ({ ...x, ...p }));
  const opt = (types: string[]) => cols.filter((c) => types.includes(c.type));
  const needX = !["kpi", "table"].includes(v.type);
  const needGroup = ["line", "stacked_bar", "heatmap"].includes(v.type);
  const xTypes = v.type === "scatter" ? ["number"] : v.type === "line" ? ["date"] : v.type === "donut" ? ["category"] : ["category", "date"];

  return (
    <Sheet open onClose={onClose} title="تعديل الرسم">
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">العنوان
          <input className="field" value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={80} />
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium">نوع العرض</p>
          <div className="flex flex-wrap gap-1.5">
            {VISUAL_TYPES.map((t) => (
              <button key={t.type} onClick={() => set({ type: t.type })} aria-pressed={v.type === t.type}
                className={`chip min-h-9 border px-3 text-sm ${v.type === t.type ? "border-transparent bg-primary text-on-primary" : "border-outline-strong text-muted"}`}>{t.label}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {needX && (
            <label className="flex flex-col gap-1 text-sm font-medium">المحور
              <select className="field" value={v.x ?? ""} onChange={(e) => set({ x: e.target.value || undefined })}>
                <option value="">—</option>{opt(xTypes).map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </label>
          )}
          {v.type !== "table" && (
            <label className="flex flex-col gap-1 text-sm font-medium">القيمة
              <select className="field" value={v.y ?? ""} onChange={(e) => set({ y: e.target.value || undefined, agg: defaultAgg(e.target.value) })}>
                <option value="">—</option>{opt(["number"]).map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </label>
          )}
          {needGroup && (
            <label className="flex flex-col gap-1 text-sm font-medium">التقسيم {v.type === "line" && <span className="text-xs font-normal text-muted">(اختياري)</span>}
              <select className="field" value={v.group ?? ""} onChange={(e) => set({ group: e.target.value || undefined })}>
                <option value="">—</option>{opt(["category"]).map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </label>
          )}
          {v.type !== "table" && v.type !== "scatter" && (
            <label className="flex flex-col gap-1 text-sm font-medium">التجميع
              <select className="field" value={v.agg ?? defaultAgg(v.y)} onChange={(e) => set({ agg: e.target.value as Visual["agg"] })}>
                <option value="sum">مجموع</option><option value="avg">متوسط</option><option value="count">عدد الصفوف</option><option value="max">أعلى</option><option value="min">أدنى</option>
              </select>
            </label>
          )}
          {(v.type === "bar" || v.type === "stacked_bar") && (
            <>
              <label className="flex flex-col gap-1 text-sm font-medium">الترتيب
                <select className="field" value={v.sort ?? "none"} onChange={(e) => set({ sort: e.target.value as Visual["sort"] })}>
                  <option value="desc">من الأعلى</option><option value="asc">من الأدنى</option><option value="none">كما في البيانات</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">أقصى عدد فئات
                <input type="number" min={3} max={30} className="field" value={v.limit ?? 15} onChange={(e) => set({ limit: Number(e.target.value) })} />
              </label>
            </>
          )}
        </div>
        {problem ? <Alert kind="error">{problem}</Alert> : ds && !("error" in ds) && v.type !== "kpi" && v.type !== "table" && (
          <div className="rounded-xl border border-outline p-2"><VisualChart v={v} rows={ds.rows} columns={ds.columns} /></div>
        )}
        <div className="flex gap-2">
          <button className="btn btn-outline flex-1" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary flex-1" disabled={!!problem} onClick={() => onSave({ ...v, why: v.why || "اختيار يدوي" })}>حفظ</button>
        </div>
      </div>
    </Sheet>
  );
}
