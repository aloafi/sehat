"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { RoleName, UserRow } from "@/lib/types";
import { ROLES } from "@/lib/roles";
import { fmtDateTime } from "@/lib/format";
import { Alert, PageHeader, Skeleton } from "@/components/ui";
import { useAuth } from "@/components/auth";

export default function AdminPage() {
  const { me, refreshMe } = useAuth();
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.users().then(setUsers).catch((e) => setError(e.message));
  }, []);

  async function toggle(u: UserRow, role: RoleName) {
    const grant = !u.roles.includes(role);
    setBusy(`${u.user_id}|${role}`);
    setError(null);
    try {
      setUsers(await api.setRole(u.user_id, role, grant));
      if (u.user_id === me?.user_id) await refreshMe();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader title="المستخدمون والصلاحيات" subtitle="الصلاحيات تُفرض في قاعدة البيانات، وكل تغيير يُسجَّل في سجل التدقيق" />
      {error && <div className="mb-4"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}

      <div className="mb-4 grid gap-2 text-xs text-muted sm:grid-cols-2 xl:grid-cols-3">
        {ROLES.map((r) => (
          <p key={r.key} className="rounded-xl bg-surface-2 px-3 py-2"><b className="text-ink">{r.label}:</b> {r.hint}</p>
        ))}
      </div>

      {!users ? (
        <div className="grid gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <ul className="grid gap-3">
          {users.map((u) => (
            <li key={u.user_id} className="card p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{u.name || u.email}{u.user_id === me?.user_id && <span className="text-muted"> (أنتِ)</span>}</p>
                  <p className="truncate text-xs text-muted" dir="ltr">{u.email}</p>
                </div>
                <p className="text-xs text-muted">انضم {fmtDateTime(u.created_at)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {ROLES.map((r) => {
                  const on = u.roles.includes(r.key);
                  return (
                    <button
                      key={r.key}
                      onClick={() => toggle(u, r.key)}
                      disabled={busy !== null}
                      aria-pressed={on}
                      className={`chip min-h-9 border px-3 text-sm transition ${
                        on ? "border-transparent bg-primary text-on-primary" : "border-outline-strong bg-transparent text-muted hover:bg-surface-2"
                      } ${busy === `${u.user_id}|${r.key}` ? "opacity-60" : ""}`}
                    >
                      {on ? "✓ " : "+ "}{r.label}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
