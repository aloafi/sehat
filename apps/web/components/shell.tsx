"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  BrainCircuit,
  ClipboardCheck,
  Database,
  Home,
  Table2,
  PanelsTopLeft,
  KeyRound,
  Sparkles,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  ShieldCheck,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "./auth";
import { Alert, Logo, Sheet, Skeleton } from "./ui";
import { can, roleLabel } from "@/lib/roles";
import { getSupabase } from "@/lib/supabase";
import type { RoleName } from "@/lib/types";

type NavItem = { href: string; label: string; short: string; icon: LucideIcon; allowed: (r: RoleName[]) => boolean; group: "main" | "admin"; also?: string[] };

// Four everyday destinations; governance pages live under «الإدارة».
const NAV: NavItem[] = [
  { href: "/", label: "الرئيسية", short: "الرئيسية", icon: Home, allowed: can.home, group: "main" },
  { href: "/brief", label: "الإحاطة التنفيذية", short: "الإحاطة", icon: BrainCircuit, allowed: can.datasets, group: "main" },
  { href: "/studio", label: "اللوحات", short: "اللوحات", icon: PanelsTopLeft, allowed: can.studio, group: "main" },
  { href: "/data", label: "البيانات", short: "البيانات", icon: Database, allowed: can.datasets, group: "main", also: ["/upload", "/explorer"] },
  { href: "/assistant", label: "المساعد الذكي", short: "المساعد", icon: Sparkles, allowed: can.viewData, group: "main" },
  { href: "/kpi", label: "مؤشرات الأداء", short: "المؤشرات", icon: LayoutDashboard, allowed: can.viewData, group: "admin" },
  { href: "/batches", label: "دفعات المؤشرات", short: "الدفعات", icon: ClipboardCheck, allowed: can.batches, group: "admin" },
  { href: "/kpis", label: "سجل المؤشرات", short: "السجل", icon: BookOpen, allowed: can.viewRegistry, group: "admin" },
  { href: "/audit", label: "سجل التدقيق", short: "التدقيق", icon: ShieldCheck, allowed: can.audit, group: "admin" },
  { href: "/admin", label: "المستخدمون والصلاحيات", short: "المستخدمون", icon: Users, allowed: can.admin, group: "admin" },
];

function isActive(path: string, href: string, also: string[] = []) {
  return href === "/" ? path === "/" : [href, ...also].some((h) => path.startsWith(h));
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, session, me, meError, signOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [more, setMore] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  async function changePassword() {
    if (!me?.email) return;
    const { error } = await getSupabase().auth.resetPasswordForEmail(me.email, { redirectTo: `${window.location.origin}/reset-password` });
    setPwMsg(error ? error.message : "أرسلنا رابط التحقق إلى بريدك لتعيين كلمة المرور الجديدة.");
  }

  useEffect(() => {
    if (ready && !session) router.replace("/login");
  }, [ready, session, router]);

  useEffect(() => setMore(false), [path]);

  if (!ready || !session || (!me && !meError)) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <Skeleton className="mb-6 h-10 w-48" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      </div>
    );
  }

  const roles = me?.roles ?? [];
  const items = NAV.filter((n) => n.allowed(roles));
  const mainItems = items.filter((n) => n.group === "main");
  const adminItems = items.filter((n) => n.group === "admin");
  const mobileMain = mainItems.slice(0, 4);
  const mobileMore = [...mainItems.slice(4), ...adminItems];
  const displayName = me?.full_name || me?.email || "";

  async function out() {
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      {/* Desktop sidebar (right side in RTL) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-l border-outline bg-surface-1 lg:flex">
        <div className="flex items-center gap-3 px-6 pt-6 pb-5">
          <Logo />
          <div>
            <p className="text-lg leading-tight font-bold">صحة</p>
            <p className="text-xs text-muted">ذكاء الأعمال الصحي</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3" aria-label="التنقل الرئيسي">
          {([["main", mainItems], ["admin", adminItems]] as const).map(([g, list]) => list.length > 0 && (
            <div key={g} className="flex flex-col gap-1">
              {g === "admin" && <p className="mt-5 mb-1 px-4 text-xs font-semibold text-muted">الإدارة والحوكمة</p>}
              {list.map((n) => {
                const active = isActive(path, n.href, n.also);
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-full px-4 font-medium transition ${g === "main" ? "min-h-12 text-[0.98rem]" : "min-h-10 text-sm"} ${
                      active ? "bg-primary-container text-on-primary-container" : "text-muted hover:bg-surface-2 hover:text-ink"
                    }`}
                  >
                    <n.icon className={g === "main" ? "size-5" : "size-4"} aria-hidden />
                    {n.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="m-3 rounded-2xl bg-surface-2 p-4">
          <p className="truncate text-sm font-semibold" title={displayName}>{displayName}</p>
          <p className="mt-0.5 truncate text-xs text-muted">{roles.map(roleLabel).join("، ") || "بلا صلاحيات"}</p>
          <button onClick={changePassword} className="mt-3 flex w-full items-center gap-2 text-xs text-muted hover:text-ink">
            <KeyRound className="size-3.5" aria-hidden /> تغيير كلمة المرور
          </button>
          {pwMsg && <p className="mt-1 text-xs text-good">{pwMsg}</p>}
          <button onClick={out} className="btn btn-outline mt-3 min-h-9 w-full text-sm">
            <LogOut className="size-4" aria-hidden /> تسجيل الخروج
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-outline bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <Logo size={32} />
            <span className="text-base font-bold">صحة</span>
          </div>
          <button
            onClick={() => setMore(true)}
            className="flex size-10 items-center justify-center rounded-full bg-primary-container text-sm font-bold text-on-primary-container"
            aria-label="الحساب والمزيد"
          >
            {(displayName || "؟").trim().charAt(0).toUpperCase()}
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12">
          {meError && <Alert kind="error">{meError}</Alert>}
          {me && (me.status !== "active" || roles.length === 0) ? (
            <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
              <h1 className="text-xl font-bold">{me.status === "disabled" ? "الحساب موقوف" : "حسابك بانتظار التفعيل"}</h1>
              <p className="mt-2 text-sm text-muted">
                {me.status === "disabled"
                  ? "أوقف مسؤول المنصة هذا الحساب. تواصلي معه لإعادة تفعيله."
                  : "تم إنشاء الحساب بنجاح. سيفعّله مسؤول المنصة ويحدد صلاحياتك، وبعدها تظهر لك البيانات."}
              </p>
              <button onClick={out} className="btn btn-outline mt-6">تسجيل الخروج</button>
            </div>
          ) : (
            children
          )}
        </main>

        {/* Mobile bottom navigation */}
        {items.length > 0 && (
          <nav
            className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-outline bg-surface-1/95 backdrop-blur lg:hidden"
            aria-label="التنقل الرئيسي"
          >
            <div className="mx-auto flex max-w-xl items-stretch justify-around px-1">
              {mobileMain.map((n) => {
                const active = isActive(path, n.href, n.also);
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium"
                  >
                    <span className={`flex h-8 w-14 items-center justify-center rounded-full transition ${active ? "bg-primary-container text-on-primary-container" : "text-muted"}`}>
                      <n.icon className="size-5" aria-hidden />
                    </span>
                    <span className={active ? "text-ink" : "text-muted"}>{n.short}</span>
                  </Link>
                );
              })}
              {mobileMore.length > 0 && (
                <button onClick={() => setMore(true)} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium text-muted">
                  <span className={`flex h-8 w-14 items-center justify-center rounded-full ${mobileMore.some((n) => isActive(path, n.href)) ? "bg-primary-container text-on-primary-container" : ""}`}>
                    <MoreHorizontal className="size-5" aria-hidden />
                  </span>
                  المزيد
                </button>
              )}
            </div>
          </nav>
        )}
      </div>

      <Sheet open={more} onClose={() => setMore(false)} title="الحساب">
        <div className="mb-4 rounded-2xl bg-surface-2 p-4">
          <p className="font-semibold">{displayName}</p>
          {me?.email && me.full_name && <p className="text-xs text-muted" dir="ltr">{me.email}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <span key={r} className="chip bg-primary-container text-on-primary-container">{roleLabel(r)}</span>
            ))}
          </div>
        </div>
        {mobileMore.length > 0 && (
          <div className="mb-4 flex flex-col gap-1">
            {mobileMore.map((n) => (
              <Link key={n.href} href={n.href} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 hover:bg-surface-2">
                <n.icon className="size-5 text-muted" aria-hidden />
                {n.label}
              </Link>
            ))}
          </div>
        )}
        <button onClick={changePassword} className="btn btn-outline mb-2 w-full">
          <KeyRound className="size-4" aria-hidden /> تغيير كلمة المرور
        </button>
        {pwMsg && <p className="mb-2 text-center text-xs text-good">{pwMsg}</p>}
        <button onClick={out} className="btn btn-outline w-full">
          <LogOut className="size-4" aria-hidden /> تسجيل الخروج
        </button>
      </Sheet>
    </div>
  );
}
