import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
const REMEMBER_KEY = "sehat-remember";

export function setRemember(v: boolean) {
  try {
    localStorage.setItem(REMEMBER_KEY, v ? "1" : "0");
  } catch {}
}
export function getRemember(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== "0";
  } catch {
    return true;
  }
}

/** «تذكرني»: on → session survives browser restarts (localStorage); off → ends with the tab (sessionStorage). */
const storage = {
  getItem(k: string) {
    try {
      return localStorage.getItem(k) ?? sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string) {
    try {
      if (getRemember()) {
        localStorage.setItem(k, v);
        sessionStorage.removeItem(k);
      } else {
        sessionStorage.setItem(k, v);
        localStorage.removeItem(k);
      }
    } catch {}
  },
  removeItem(k: string) {
    try {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    } catch {}
  },
};

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("إعدادات الاتصال بقاعدة البيانات غير مكتملة (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).");
  }
  client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storage },
  });
  return client;
}
