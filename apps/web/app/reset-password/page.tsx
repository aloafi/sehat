"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { Alert, Logo } from "@/components/ui";

export default function ResetPassword() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    const { data: sub } = sb.auth.onAuthStateChange((evt, s) => {
      if (evt === "PASSWORD_RECOVERY" || s) setHasSession(true);
      setReady(true);
    });
    sb.auth.getSession().then(({ data }) => {
      if (data.session) setHasSession(true);
      setTimeout(() => setReady(true), 1200);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (pw.length < 10) return setError("كلمة المرور يجب ألا تقل عن 10 أحرف");
    if (pw !== pw2) return setError("كلمتا المرور غير متطابقتين");
    setBusy(true);
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setError(error.message);
    setDone(true);
    setTimeout(() => router.replace("/"), 1500);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size={48} />
          <h1 className="mt-3 text-xl font-bold">تعيين كلمة مرور جديدة</h1>
        </div>
        <div className="card p-6">
          {!ready ? (
            <p className="text-center text-sm text-muted">جارٍ التحقق من الرابط…</p>
          ) : !hasSession ? (
            <div className="flex flex-col gap-4">
              <Alert kind="error">الرابط غير صالح أو انتهت صلاحيته. اطلبي رابطاً جديداً من صفحة الدخول.</Alert>
              <button className="btn btn-outline" onClick={() => router.replace("/login")}>صفحة الدخول</button>
            </div>
          ) : done ? (
            <Alert kind="success">تم تغيير كلمة المرور بنجاح.</Alert>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4">
              {[["كلمة المرور الجديدة", pw, setPw], ["تأكيد كلمة المرور", pw2, setPw2]].map(([label, val, set]) => (
                <label key={label as string} className="flex flex-col gap-1.5 text-sm font-medium">
                  {label as string}
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                    <input className="field pr-10" dir="ltr" type="password" autoComplete="new-password" required minLength={10}
                      value={val as string} onChange={(e) => (set as (v: string) => void)(e.target.value)} />
                  </div>
                </label>
              ))}
              {error && <Alert kind="error">{error}</Alert>}
              <button className="btn btn-primary w-full" disabled={busy}>{busy ? "جارٍ…" : "حفظ كلمة المرور"}</button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
