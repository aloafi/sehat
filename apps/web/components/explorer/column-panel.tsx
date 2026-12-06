"use client";

import { useEffect, useState } from "react";
import { Check, Save } from "lucide-react";
import type { ColRole, Direction, DsColumn } from "@/lib/types";
import type { ColumnProfile } from "@/lib/cortex/profile";
import { DIRECTION_LABEL, ROLE_LABEL } from "@/lib/cortex/semantic";
import { fmtNumber } from "@/lib/format";
import { Alert } from "../ui";

const SCALE: Record<string, string> = { nominal: "اسمي", ordinal: "ترتيبي", interval: "فتري", ratio: "نسبي" };
const PHYS: Record<string, string> = { number: "رقم", date: "تاريخ", category: "تصنيف", text: "نص", empty: "فارغ" };
const CONF: Record<string, string> = { high: "ثقة عالية", medium: "ثقة متوسطة", low: "ثقة منخفضة" };

export function ColumnPanel({ c, canEdit, onSave }: { c: ColumnProfile; canEdit: boolean; onSave: (patch: Partial<DsColumn>) => Promise<void> }) {
  const [display, setDisplay] = useState(c.display);
  const [role, setRole] = useState<ColRole>(c.role);
  const [dir, setDir] = useState<Direction>(c.direction);
  const [unit, setUnit] = useState(c.unit ?? "");
  const [target, setTarget] = useState(c.target?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ k: "ok" | "err"; t: string } | null>(null);

  useEffect(() => {
    setDisplay(c.display); setRole(c.role); setDir(c.direction); setUnit(c.unit ?? ""); setTarget(c.target?.toString() ?? ""); setMsg(null);
  }, [c]);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const t = target.trim() === "" ? null : Number(target);
      if (t !== null && !Number.isFinite(t)) throw new Error("المستهدف يجب أن يكون رقماً");
      await onSave({ display: display.trim() || c.name, role, direction: dir, unit: unit.trim() || undefined, target: t as number | undefined, confirmed: true });
      setMsg({ k: "ok", t: "حُفظ التصنيف. الأرقام الأصلية لم تتغير." });
    } catch (e) {
      setMsg({ k: "err", t: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const s = c.stats;
  const maxTop = Math.max(...(c.top ?? []).map((t) => t.count), 1);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <p className="text-lg font-medium">{c.display}</p>
        {c.display !== c.name && <p className="text-xs text-muted">الاسم الأصلي: {c.name}</p>}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="chip bg-surface-2 text-muted">{PHYS[c.physical]}</span>
          <span className="chip bg-primary-container text-on-primary-container">{c.semantic.label}</span>
          <span className="chip bg-surface-2 text-muted">{ROLE_LABEL[c.role]}</span>
          <span className="chip bg-surface-2 text-muted">مقياس {SCALE[c.scale]}</span>
          {c.confirmed ? <span className="chip bg-good-bg text-good"><Check className="size-3" aria-hidden /> مؤكَّد</span> : <span className="chip bg-warn-bg text-warn">{CONF[c.semantic.confidence]} — يحتاج تأكيداً</span>}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Stat k="الصفوف" v={c.rows} />
        <Stat k="مفقود" v={c.missing} sub={`${Math.round(c.missingPct * 100)}٪`} bad={c.missing > 0} />
        <Stat k="قيم مختلفة" v={c.distinct} />
        {s && <>
          <Stat k="المجموع" v={s.sum} /><Stat k="المتوسط" v={s.mean} /><Stat k="الوسيط" v={s.median} />
          <Stat k="الأدنى" v={s.min} /><Stat k="الأعلى" v={s.max} /><Stat k="الانحراف المعياري" v={s.std} />
          <Stat k="الربيع الأول" v={s.q1} /><Stat k="الربيع الثالث" v={s.q3} /><Stat k="قيم متطرفة" v={s.outliers} bad={s.outliers > 0} />
        </>}
      </dl>

      {c.temporal && (
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="font-medium">التغطية الزمنية</p>
          <p className="mt-1 text-muted"><span className="num">{c.temporal.first}</span> ← <span className="num">{c.temporal.last}</span> · <span className="num">{c.temporal.periods}</span> فترة</p>
          {c.temporal.gaps.length > 0 && <p className="mt-1 text-bad">فترات مفقودة: <span className="num">{c.temporal.gaps.slice(0, 6).join("، ")}</span></p>}
        </div>
      )}

      {c.top && c.top.length > 0 && (
        <div>
          <p className="mb-2 font-medium">أكثر القيم تكراراً</p>
          <ul className="flex flex-col gap-1">
            {c.top.slice(0, 8).map((t) => (
              <li key={t.value} className="flex items-center gap-2">
                <span className="w-28 shrink-0 truncate" title={t.value}>{t.value}</span>
                <span className="h-2 flex-1 rounded-full bg-surface-2"><span className="block h-2 rounded-full bg-primary" style={{ width: `${(t.count / maxTop) * 100}%` }} /></span>
                <span className="num w-8 text-left text-xs text-muted">{t.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {c.quality.issues.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn-bg/50 p-3">
          <p className="font-medium text-warn">ملاحظات الجودة · <span className="num">{c.quality.score}</span>/100</p>
          <ul className="mt-1 list-disc pr-5 text-ink">{c.quality.issues.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      )}

      <div className="border-t border-outline pt-4">
        <p className="mb-2 font-medium">تصحيح التفسير {!canEdit && <span className="text-xs font-normal text-muted">(لمصمم اللوحات وأمين البيانات)</span>}</p>
        <fieldset disabled={!canEdit} className="grid grid-cols-2 gap-3 disabled:opacity-60">
          <label className="col-span-2 flex flex-col gap-1">اسم العرض<input className="field" value={display} onChange={(e) => setDisplay(e.target.value)} maxLength={60} /></label>
          <label className="flex flex-col gap-1">الدور التحليلي
            <select className="field" value={role} onChange={(e) => setRole(e.target.value as ColRole)}>
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">الاتجاه
            <select className="field" value={dir} onChange={(e) => setDir(e.target.value as Direction)}>
              {Object.entries(DIRECTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">الوحدة<input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={20} placeholder="٪، دقيقة، ريال" /></label>
          <label className="flex flex-col gap-1">المستهدف<input className="field num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="اختياري" /></label>
        </fieldset>
        {msg && <div className="mt-3"><Alert kind={msg.k === "ok" ? "success" : "error"}>{msg.t}</Alert></div>}
        {canEdit && <button className="btn btn-primary mt-3 w-full" onClick={save} disabled={busy}><Save className="size-4" aria-hidden /> {busy ? "جارٍ الحفظ…" : "حفظ وتأكيد التصنيف"}</button>}
      </div>
    </div>
  );
}

function Stat({ k, v, sub, bad }: { k: string; v: number; sub?: string; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-2 p-2">
      <dt className="text-[0.7rem] text-muted">{k}</dt>
      <dd className={`num text-sm font-medium ${bad ? "text-bad" : ""}`}>{fmtNumber(v, Number.isInteger(v) ? 0 : 2)}{sub && <span className="mr-1 text-xs text-muted">{sub}</span>}</dd>
    </div>
  );
}
