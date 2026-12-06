"use client";

import type { ReactNode } from "react";
import { AlertTriangle, FlaskConical, Info, X } from "lucide-react";

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="var(--primary)" />
      <path
        d="M7 22h6l3-8 5 14 4-10 2 4h6"
        fill="none"
        stroke="var(--on-primary)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[1.45rem] font-bold leading-tight sm:text-[1.7rem]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SyntheticBanner() {
  return (
    <div role="note" className="mb-4 flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-bg px-4 py-3 text-sm text-warn">
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <b>بيانات تجريبية مُصطنعة.</b> الأرقام المعروضة مولّدة للتطوير والعرض فقط ولا تمثل أي منشأة أو مريض حقيقي.
      </p>
    </div>
  );
}

export function Alert({ kind = "info", children, onClose }: { kind?: "info" | "error" | "success"; children: ReactNode; onClose?: () => void }) {
  const cls =
    kind === "error"
      ? "border-bad/30 bg-bad-bg text-bad"
      : kind === "success"
        ? "border-good/30 bg-good-bg text-good"
        : "border-outline bg-surface-2 text-ink";
  const Icon = kind === "error" ? AlertTriangle : Info;
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${cls}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button onClick={onClose} aria-label="إغلاق" className="-m-1 rounded-full p-1 opacity-70 hover:opacity-100">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 text-muted">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-black/40" aria-label="إغلاق" onClick={onClose} />
      <div className="card relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-b-none p-5 sm:max-w-lg sm:rounded-b-[1.25rem] safe-bottom">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} aria-label="إغلاق" className="rounded-full p-2 hover:bg-surface-2">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
