"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  ClipboardCheck,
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
import type { RoleName } from "@/lib/types";

type NavItem = { href: string; label: string; short: string; icon: LucideIcon; allowed: (r: RoleName[]) => boolean };

const NAV: NavItem[] = [
  { href: "/", label: "لوحة القيادة", short: "اللوحة", icon: LayoutDashboard, allowed: can.viewData },
  { href: "/kpis", label: "سجل المؤشرات", short: "المؤشرات", icon: BookOpen, allowed: can.viewRegistry },
  { href: "/upload", label: "رفع البيانات", short: "الرفع", icon: Upload, allowed: can.upload },
  { href: "/batches", label: "الدفعات والاعتماد", short: "الاعتماد", icon: ClipboardCheck, allowed: can.batches },
  { href: "/audit", label: "سجل التدقيق", short: "التدقيق", icon: ShieldCheck, allowed: can.audit },
  { href: "/admin", label: "المستخدمون والصلاحيات", short: "المستخدمون", icon: Users, allowed: can.admin },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, session, me, meError, signOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [more, setMore] = useState(false);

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
  const mobileMain = items.length > 5 ? items.slice(0, 4) : items;
  const mobileMore = items.length > 5 ? items.slice(4) : [];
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
          {items.map((n) => {
            const active = isActive(path, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-full px-4 text-[0.95rem] font-medium transition ${
                  active ? "bg-primary-container text-on-primary-container" : "text-muted hover:bg-surface-2 hover:text-ink"
                }`}
              >
                <n.icon className="size-[1.15rem]" aria-hidden />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="m-3 rounded-2xl bg-surface-2 p-4">
          <p className="truncate text-sm font-semibold" title={displayName}>{displayName}</p>
          <p className="mt-0.5 truncate text-xs text-muted">{roles.map(roleLabel).join("، ") || "بلا صلاحيات"}</p>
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
          {me && roles.length === 0 ? (
            <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
              <h1 className="text-xl font-bold">حسابك بانتظار منح الصلاحيات</h1>
              <p className="mt-2 text-sm text-muted">
                تم إنشاء الحساب بنجاح. سيمنحك مسؤول المنصة الدور المناسب، وبعدها تظهر لك البيانات.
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
                const active = isActive(path, n.href);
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
        <button onClick={out} className="btn btn-outline w-full">
          <LogOut className="size-4" aria-hidden /> تسجيل الخروج
        </button>
      </Sheet>
    </div>
  );
}
