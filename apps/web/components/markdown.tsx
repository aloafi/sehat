"use client";

import { Fragment, type ReactNode } from "react";

/** Minimal, safe Markdown renderer (no HTML injection): headings, bold, bullets, numbered lists, tables. */
function inline(text: string, key: string | number): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\p{L}\d])_[^_]+_(?![\p{L}\d])|(?<![*\p{L}\d])\*[^*\s][^*]*\*(?![*\p{L}\d]))/gu).filter(Boolean);
  return (
    <Fragment key={key}>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-bold text-ink">{p.slice(2, -2)}</strong>
        ) : (p.startsWith("_") && p.endsWith("_") && p.length > 2) || (p.startsWith("*") && p.endsWith("*") && p.length > 2) ? (
          <em key={i} className="text-muted not-italic">{p.slice(1, -1)}</em>
        ) : p.startsWith("`") && p.endsWith("`") ? (
          <code key={i} className="num rounded bg-surface-2 px-1 text-[0.85em]">{p.slice(1, -1)}</code>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </Fragment>
  );
}

export function Markdown({ text, compact = false }: { text: string; compact?: boolean }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const gap = compact ? "mt-1.5" : "mt-2.5";
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      out.push(<p key={i} className={`${gap} font-bold text-ink first:mt-0`}>{inline(h[2], i)}</p>);
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const cells = lines[i].trim().slice(1, -1).split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      out.push(
        <div key={`t${i}`} className={`${gap} overflow-x-auto rounded-xl border border-outline scroll-thin`}>
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? "bg-surface-2 font-semibold" : "border-t border-outline"}>
                  {r.map((c, ci) => <td key={ci} className="px-3 py-1.5 text-right">{inline(c, ci)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
        i++;
      }
      const Tag = ordered ? "ol" : "ul";
      out.push(
        <Tag key={`l${i}`} className={`${gap} space-y-1 pr-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-primary`}>
          {items.map((it, k) => <li key={k}>{inline(it, k)}</li>)}
        </Tag>,
      );
      continue;
    }
    out.push(<p key={i} className={`${gap} first:mt-0`}>{inline(l, i)}</p>);
    i++;
  }
  return <div className="text-[0.95rem] leading-relaxed text-ink/90">{out}</div>;
}
