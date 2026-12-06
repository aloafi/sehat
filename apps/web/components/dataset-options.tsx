import type { DatasetMeta } from "@/lib/types";

/** <option>s grouped by folder, so tables from different workbooks never look alike. */
export function DatasetOptions({ list, prefix = "", note }: { list: DatasetMeta[]; prefix?: string; note?: (d: DatasetMeta) => string }) {
  const groups = new Map<string, DatasetMeta[]>();
  for (const d of list) groups.set(d.folder || "عام", [...(groups.get(d.folder || "عام") ?? []), d]);
  return (
    <>
      {[...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "ar")).map(([f, ds]) => (
        <optgroup key={f} label={`📁 ${f}`}>
          {ds.map((d) => <option key={d.id} value={`${prefix}${d.id}`}>{d.name}{d.sheet && d.sheet !== d.name ? ` — ${d.sheet}` : ""}{note?.(d) ?? ""}</option>)}
        </optgroup>
      ))}
    </>
  );
}
