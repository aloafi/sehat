"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RotateCcw } from "lucide-react";

/** A crash in one page stays inside that page: the menu keeps working and the user can retry. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
      <h1 className="text-xl font-bold">تعذّر عرض هذه الصفحة</h1>
      <p className="mt-2 text-sm text-muted">حدث خطأ أثناء عرض البيانات. بياناتك محفوظة ولم يتغير شيء.</p>
      {error.message && <p className="mt-3 rounded-xl bg-surface-2 p-2 text-xs text-muted" dir="auto">{error.message}</p>}
      <div className="mt-6 flex justify-center gap-2">
        <button className="btn btn-primary" onClick={reset}><RotateCcw className="size-4" aria-hidden /> حاولي مجدداً</button>
        <Link href="/" className="btn btn-outline">الرئيسية</Link>
      </div>
    </div>
  );
}
