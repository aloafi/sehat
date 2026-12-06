"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, User } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { useAuth } from "@/components/auth";
import { Alert, Logo } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const { session, ready } = useAuth();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (ready && session) router.replace("/");
  }, [ready, session, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    const sb = getSupabase();
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace("/");
      } else {
        if (password.length < 10) throw new Error("كلمة المرور يجب ألا تقل عن 10 أحرف");
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) router.replace("/");
        else setInfo("أُرسل رابط التفعيل إلى بريدك. افتحيه ثم سجّلي الدخول.");
      }
    } catch (err) {
      const m = (err as Error).message;
      setError(
        /Invalid login/i.test(m)
          ? "البريد أو كلمة المرور غير صحيحة"
          : /Email not confirmed/i.test(m)
            ? "لم يُفعَّل البريد بعد. افتحي رابط التفعيل المرسل إليك."
            : /already registered/i.test(m)
              ? "هذا البريد مسجّل مسبقاً"
              : m,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo size={56} />
          <h1 className="mt-4 text-2xl font-bold">صحة</h1>
          <p className="mt-1 text-sm text-muted">منصة ذكاء الأعمال لمؤشرات الأداء الصحي</p>
        </div>

        <div className="card p-6 sm:p-7">
          <div className="mb-6 grid grid-cols-2 rounded-full bg-surface-2 p-1 text-sm font-semibold" role="tablist">
            {(["in", "up"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => { setMode(m); setError(null); setInfo(null); }}
                className={`min-h-10 rounded-full transition ${mode === m ? "bg-surface-1 text-ink shadow-sm" : "text-muted"}`}
              >
                {m === "in" ? "تسجيل الدخول" : "حساب جديد"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4">
            {mode === "up" && (
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                الاسم
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                  <input className="field pr-10" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" />
                </div>
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              البريد الإلكتروني
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input className="field pr-10" dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
              </div>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              كلمة المرور
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  className="field pr-10"
                  dir="ltr"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={mode === "up" ? 10 : 1}
                  autoComplete={mode === "in" ? "current-password" : "new-password"}
                />
              </div>
            </label>

            {error && <Alert kind="error">{error}</Alert>}
            {info && <Alert kind="success">{info}</Alert>}

            <button className="btn btn-primary mt-1 w-full" disabled={busy}>
              {busy ? "جارٍ…" : mode === "in" ? "دخول" : "إنشاء الحساب"}
            </button>
          </form>

          {mode === "up" && (
            <p className="mt-5 text-xs leading-relaxed text-muted">
              الحساب الجديد لا يرى أي بيانات حتى يمنحه مسؤول المنصة صلاحية مناسبة.
            </p>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-muted">لا تُرفع بيانات مرضى فردية في هذه المرحلة — البيانات المجمّعة فقط.</p>
      </div>
    </main>
  );
}
