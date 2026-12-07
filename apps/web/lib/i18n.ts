/**
 * UI text lives in i18n/ar.json (protocol §2). `t("a.b.c", { n: 3 })` reads a nested key and fills {placeholders}.
 * A missing key throws in development so it is caught by tests, and returns the key itself in production.
 */
import ar from "@/i18n/ar.json";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export function lookup(path: string): Json {
  let cur: Json = ar as Json;
  for (const part of path.split(".")) {
    if (cur && typeof cur === "object" && !Array.isArray(cur) && part in cur) cur = (cur as Record<string, Json>)[part];
    else {
      if (process.env.NODE_ENV !== "production") throw new Error(`missing i18n key: ${path}`);
      return path;
    }
  }
  return cur;
}

export function t(path: string, vars?: Record<string, string | number>): string {
  const v = lookup(path);
  const s = typeof v === "string" ? v : path;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`)) : s;
}

export function tList(path: string): string[] {
  const v = lookup(path);
  return Array.isArray(v) ? v.map(String) : [];
}
