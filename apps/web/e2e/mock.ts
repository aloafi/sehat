/**
 * Synthetic backend for the regression suite. Every Supabase call (auth, RPC, edge functions) is answered here,
 * so the tests run the real built app with no network, no secrets and no real data.
 * Calls are recorded so a test can assert what the app asked the server to do.
 */
import type { Page, Route } from "@playwright/test";

export const SUPABASE_HOST = "e2e-mock.supabase.co";
const REF = SUPABASE_HOST.split(".")[0];

export type Call = { kind: "rpc" | "fn" | "auth"; name: string; body: Record<string, unknown> };

const user = { id: "u1", email: "ceo@example.test", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
export const session = () => ({ access_token: "e2e.jwt.token", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user });

const ROLES = ["executive_viewer", "report_editor", "approver", "platform_admin", "auditor"];
const HOSP = ["الواحة", "النخيل", "الياسمين", "الريحان", "السدرة", "الغدير"];
const AGES: [string, number][] = [["أقل من 15", 0.8], ["15–44", 1.3], ["45–64", 1], ["65 فأكثر", 0.7]];
const cols = [
  { name: "الشهر", type: "date" }, { name: "المنشأة", type: "category" }, { name: "الفئة العمرية", type: "category" },
  { name: "عدد الزيارات", type: "number" }, { name: "متوسط الانتظار (دقيقة)", type: "number" },
];
const rows: Record<string, string | number>[] = [];
let seed = 7;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
for (let m = 0; m < 12; m++) for (const h of HOSP) for (const [a, w] of AGES) {
  const ym = `${2025 + Math.floor((11 + m) / 12)}-${String(((11 + m) % 12) + 1).padStart(2, "0")}`;
  rows.push({ "الشهر": ym, "المنشأة": "مستشفى " + h, "الفئة العمرية": a, "عدد الزيارات": Math.round(600 * w + rnd() * 300), "متوسط الانتظار (دقيقة)": Math.round((30 + rnd() * 30) * 10) / 10 });
}
const visuals = [
  { type: "kpi", title: "إجمالي الزيارات", y: "عدد الزيارات", agg: "sum", why: "حجم الطلب" },
  { type: "line", title: "الزيارات شهرياً", x: "الشهر", y: "عدد الزيارات", agg: "sum", why: "الاتجاه" },
  { type: "bar", title: "الزيارات حسب المنشأة", x: "المنشأة", y: "عدد الزيارات", agg: "sum", sort: "desc", why: "مقارنة" },
];
const dsMeta = {
  id: "d1", name: "زيارات الطوارئ (اصطناعية)", description: null, file: "er.xlsx", status: "published", rows: rows.length, columns: cols,
  synthetic: true, created_at: "2026-12-06T12:00:00Z", created_by: "النظام", reviewed_by: null, reviewed_at: null, note: null,
  has_viz: true, mine: false, can_review: false, folder: "الطوارئ", sheet: null, modified: false, can_delete: true, can_accept_edit: false,
};
const layout = [
  { id: "w1", kind: "section", title: "الطوارئ", size: "full" },
  { id: "w2", kind: "chart", dataset_id: "d1", size: "s", visual: visuals[0] },
  { id: "w3", kind: "chart", dataset_id: "d1", size: "l", visual: visuals[1] },
  { id: "w4", kind: "chart", dataset_id: "d1", size: "m", visual: visuals[2] },
];

export type MockOptions = { ai?: boolean; users?: unknown[]; datasets?: Record<string, unknown>[] };

/** Dataset list entries shaped like the default one (used to reproduce naming patterns in discovery screenshots). */
export const datasetLike = (o: Record<string, unknown>) => ({ ...dsMeta, ...o });

export async function mockBackend(page: Page, opts: MockOptions = {}) {
  const ai = opts.ai ?? true;
  const calls: Call[] = [];
  const rpc: Record<string, unknown> = {
    api_me: { user_id: "u1", email: user.email, full_name: "إيمان", status: "active", roles: ROLES },
    api_kpis: [], api_orgs: [], api_kpi_values: [], api_kpi_by_unit: [], api_batches: [],
    api_datasets: opts.datasets ?? [dsMeta],
    api_dataset: { id: "d1", name: dsMeta.name, description: null, status: "published", synthetic: true, columns: cols, rows_count: rows.length, viz: { headline: "", visuals }, viz_source: "engine", viz_at: null, created_at: dsMeta.created_at, rows, row_nos: rows.map((_, i) => i + 1), modified: false },
    api_home_dashboard: "h1",
    api_dashboard: { id: "h1", title: "لوحة الرئيس التنفيذي", description: null, layout, status: "published", is_home: true, version: 3, mode: "view", can_publish: true, can_edit: true, published_at: "2026-12-06T13:50:00Z" },
    api_dashboards: [{ id: "h1", title: "لوحة الرئيس التنفيذي", description: null, status: "changed", is_home: true, updated_at: "2026-12-06T13:50:00Z", published_at: "2026-12-06T13:50:00Z", widgets: 3, can_edit: true, can_publish: true }],
    api_save_dashboard: { version: 4, status: "changed" }, api_publish_dashboard: { status: "published" },
    api_conversations: [{ id: "c1", title: "ما أهم المؤشرات؟", scope: null, updated_at: "2026-12-06T13:00:00Z" }],
    api_conversation: { id: "c1", title: "ما أهم المؤشرات؟", scope: { type: "kpi", org: null, period: null }, messages: [{ role: "user", content: "ما أهم المؤشرات؟" }, { role: "assistant", content: "**الخلاصة:** الطلب مستقر." }] },
    api_users: opts.users ?? [], api_activate_user: opts.users ?? [], api_synthetic_summary: { kpi_values: 0, datasets: 1 },
    api_submit_dataset: { status: "submitted", quarantined: false, id: "d9", columns: cols },
    api_widget_conversation: null,
    api_dataset_history: [{ at: "2026-12-07T08:00:00Z", actor: "editor@example.test", action: "dataset.edited", detail: { ops: [{ k: "delete_rows", count: 2 }], was_published: true } }],
    api_dataset_versions: [
      { version: 2, rows: rows.length - 2, columns: cols.length, ops: [{ k: "delete_rows", count: 2 }], restored_from: null, at: "2026-12-07T08:00:00Z", by: "editor@example.test", current: true },
      { version: 1, rows: rows.length, columns: cols.length, ops: null, restored_from: null, at: "2026-12-06T12:00:00Z", by: "النظام", current: false },
    ],
    api_archive: { datasets: [{ id: "d7", name: "مجموعة مؤرشفة (اصطناعية)", folder: "الطوارئ", rows: 12, archived_at: "2026-12-07T09:00:00Z", archived_by: "editor@example.test", reason: null, can_restore: true }], dashboards: [] },
  };

  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.addInitScript(([key, s]) => { localStorage.setItem(key, s); }, [`sb-${REF}-auth-token`, JSON.stringify(session())]);
  await page.route(`https://${SUPABASE_HOST}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, body: "ok" });
    const body = (() => { try { return JSON.parse(req.postData() ?? "{}"); } catch { return {}; } })();
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.split("/").pop()!;
      calls.push({ kind: "rpc", name, body });
      if (name === "api_dashboard" && body.p_mode === "edit") return json(route, { ...(rpc.api_dashboard as object), status: "changed", mode: "edit" });
      return json(route, name in rpc ? rpc[name] : []);
    }
    if (url.pathname.startsWith("/functions/v1/")) {
      const name = url.pathname.split("/").pop()!;
      calls.push({ kind: "fn", name, body });
      if (!ai) return json(route, { error: "ai_not_configured", message: "مفتاح الذكاء الاصطناعي غير مضبوط" }, 503);
      if (body.action === "status") return json(route, { configured: true, model: "e2e", used_today: 0, limit: 150, allowed: true });
      if (name === "cortex" && body.action === "consult") return json(route, { headline: "الطلب مستقر والانتظار متفاوت بين المنشآت", situation: "الطلب مستقر.", complication: "", resolution: "مراجعة السعة.", insights: [], priorities: [], questions: [] });
      return json(route, { text: "قراءة اصطناعية.", reply: "**الخلاصة:** مستقر.", conversation_id: "c1" });
    }
    if (url.pathname.startsWith("/auth/v1/token")) {
      calls.push({ kind: "auth", name: "token", body });
      return json(route, session());
    }
    if (url.pathname.startsWith("/auth/v1/user")) return json(route, user);
    if (url.pathname.startsWith("/auth/v1/logout")) return route.fulfill({ status: 204, body: "" });
    return json(route, {});
  });
  return { calls, rpc };
}
