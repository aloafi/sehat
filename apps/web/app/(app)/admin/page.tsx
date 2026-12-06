"use client";

import { useEffect, useState } from "react";
import { FlaskConical, ShieldOff, UserCheck, UserX } from "lucide-react";
import { api } from "@/lib/api";
import type { RoleName, UserRow } from "@/lib/types";
import { ROLES } from "@/lib/roles";
import { fmtDateTime } from "@/lib/format";
import { Alert, PageHeader, Sheet, Skeleton } from "@/components/ui";
import { useAuth } from "@/components/auth";

const statusChip = {
  pending: { label: "بانتظار التفعيل", cls: "bg-warn-bg text-warn" },
  active: { label: "مفعّل", cls: "bg-good-bg text-good" },
  disabled: { label: "موقوف", cls: "bg-bad-bg text-bad" },
};

export default function AdminPage() {
  const { me, refreshMe } = useAuth();
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, RoleName[]>>({});
  const [syn, setSyn] = useState<{ kpi_values: number; datasets: number } | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    api.users().then(setUsers).catch((e) => setError(e.message));
    api.syntheticSummary().then(setSyn).catch(() => {});
  }, []);

  async function run<T>(key: string, fn: () => Promise<T>, msg?: string) {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      if (msg) setOk(msg);
      return r;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function toggle(u: UserRow, role: RoleName) {
    const r = await run(`${u.user_id}|${role}`, () => api.setRole(u.user_id, role, !u.roles.includes(role)));
    if (r) {
      setUsers(r);
      if (u.user_id === me?.user_id) refreshMe();
    }
  }

  async function activate(u: UserRow) {
    const roles = pick[u.user_id] ?? ["executive_viewer"];
    const r = await run(u.user_id, () => api.activateUser(u.user_id, roles), `فُعّل حساب ${u.email}.`);
    if (r) setUsers(r);
  }

  async function setStatus(u: UserRow, s: "active" | "disabled") {
    const r = await run(u.user_id, () => api.setUserStatus(u.user_id, s), s === "disabled" ? `أُوقف حساب ${u.email}.` : `أُعيد تفعيل ${u.email}.`);
    if (r) setUsers(r);
  }

  async function deleteSynthetic() {
    const r = await run("syn", () => api.deleteSynthetic(confirmText));
    if (r) {
      setOk(`حُذفت البيانات التجريبية: ${r.kpi_values} قيمة مؤشر و${r.datasets} مجموعة بيانات.`);
      setDelOpen(false);
      setConfirmText("");
      api.syntheticSummary().then(setSyn).catch(() => {});
    }
  }

  const pending = (users ?? []).filter((u) => u.status === "pending");
  const others = (users ?? []).filter((u) => u.status !== "pending");

  return (
    <div>
      <PageHeader title="المستخدمون والصلاحيات" subtitle="كل حساب جديد يبقى معلّقاً حتى تفعّليه وتحددي صلاحياته. كل تغيير يُسجَّل في سجل التدقيق." />
      {error && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}
      {ok && <div className="mb-4"><Alert kind="success" onClose={() => setOk(null)}>{ok}</Alert></div>}

      {!users ? (
        <div className="grid gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          {pending.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-3 flex items-center gap-2 font-bold">طلبات بانتظار التفعيل <span className="chip bg-warn-bg text-warn num">{pending.length}</span></h2>
              <ul className="grid gap-3">
                {pending.map((u) => {
                  const sel = pick[u.user_id] ?? ["executive_viewer"];
                  return (
                    <li key={u.user_id} className="card border-warn/40 p-4 sm:p-5">
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold">{u.name || u.email}</p>
                          <p className="truncate text-xs text-muted" dir="ltr">{u.email}</p>
                        </div>
                        <p className="text-xs text-muted">طلب في {fmtDateTime(u.created_at)}</p>
                      </div>
                      <p className="mb-2 text-xs font-semibold text-muted">اختاري الصلاحيات:</p>
                      <div className="flex flex-wrap gap-2">
                        {ROLES.map((r) => {
                          const on = sel.includes(r.key);
                          return (
                            <button key={r.key} aria-pressed={on}
                              onClick={() => setPick((p) => ({ ...p, [u.user_id]: on ? sel.filter((x) => x !== r.key) : [...sel, r.key] }))}
                              className={`chip min-h-9 border px-3 text-sm ${on ? "border-transparent bg-primary text-on-primary" : "border-outline-strong text-muted hover:bg-surface-2"}`}>
                              {on ? "✓ " : "+ "}{r.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-4 flex justify-end">
                        <button className="btn btn-primary" disabled={busy !== null || sel.length === 0} onClick={() => activate(u)}>
                          <UserCheck className="size-4" aria-hidden /> تفعيل الحساب
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section>
            <h2 className="mb-3 font-bold">المستخدمون</h2>
            <ul className="grid gap-3">
              {others.map((u) => {
                const self = u.user_id === me?.user_id;
                return (
                  <li key={u.user_id} className={`card p-4 sm:p-5 ${u.status === "disabled" ? "opacity-75" : ""}`}>
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">{u.name || u.email}{self && <span className="text-muted"> (أنتِ)</span>}</p>
                        <p className="truncate text-xs text-muted" dir="ltr">{u.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`chip ${statusChip[u.status].cls}`}>{statusChip[u.status].label}</span>
                        {!self && (u.status === "active" ? (
                          <button className="btn btn-outline min-h-8 px-3 text-xs" disabled={busy !== null} onClick={() => setStatus(u, "disabled")}>
                            <UserX className="size-3.5" aria-hidden /> إيقاف
                          </button>
                        ) : (
                          <button className="btn btn-outline min-h-8 px-3 text-xs" disabled={busy !== null} onClick={() => setStatus(u, "active")}>
                            <UserCheck className="size-3.5" aria-hidden /> إعادة تفعيل
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ROLES.map((r) => {
                        const on = u.roles.includes(r.key);
                        return (
                          <button key={r.key} onClick={() => toggle(u, r.key)} disabled={busy !== null} aria-pressed={on} title={r.hint}
                            className={`chip min-h-9 border px-3 text-sm transition ${on ? "border-transparent bg-primary text-on-primary" : "border-outline-strong bg-transparent text-muted hover:bg-surface-2"} ${busy === `${u.user_id}|${r.key}` ? "opacity-60" : ""}`}>
                            {on ? "✓ " : "+ "}{r.label}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="mt-8">
            <h2 className="mb-3 font-bold">البيانات التجريبية</h2>
            <div className="card flex flex-col gap-4 border-bad/30 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-start gap-3">
                <FlaskConical className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
                <div>
                  <p className="font-semibold">حذف كل البيانات المُصطنعة</p>
                  <p className="mt-0.5 text-sm text-muted">
                    {syn ? <>الموجود الآن: <span className="num">{syn.kpi_values}</span> قيمة مؤشر و<span className="num">{syn.datasets}</span> مجموعة بيانات تجريبية.</> : "…"}
                    {" "}لا يمس البيانات الفعلية. لا يمكن التراجع عنه.
                  </p>
                </div>
              </div>
              <button className="btn btn-danger shrink-0" disabled={!syn || (syn.kpi_values === 0 && syn.datasets === 0)} onClick={() => setDelOpen(true)}>
                <ShieldOff className="size-4" aria-hidden /> حذف البيانات التجريبية
              </button>
            </div>
          </section>
        </>
      )}

      <Sheet open={delOpen} onClose={() => { setDelOpen(false); setConfirmText(""); }} title="تأكيد حذف البيانات التجريبية">
        <div className="flex flex-col gap-4">
          <Alert kind="error">سيُحذف نهائياً كل ما هو موسوم «تجريبي». لوحة القيادة ستعرض بعدها البيانات الفعلية المعتمدة فقط.</Alert>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            اكتبي كلمة «حذف» للتأكيد
            <input className="field" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className="btn btn-outline flex-1" onClick={() => { setDelOpen(false); setConfirmText(""); }}>إلغاء</button>
            <button className="btn btn-danger flex-1" disabled={confirmText.trim() !== "حذف" || busy !== null} onClick={deleteSynthetic}>
              {busy === "syn" ? "جارٍ الحذف…" : "حذف نهائي"}
            </button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
