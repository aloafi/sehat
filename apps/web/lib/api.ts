import { getSupabase } from "./supabase";
import type {
  AiScope,
  AuditEvent,
  Batch,
  BatchRow,
  ChatMsg,
  CleanPlan,
  Dashboard,
  DashboardMeta,
  Conversation,
  DatasetFull,
  DatasetMeta,
  DsColumn,
  Kpi,
  KpiValue,
  Me,
  Org,
  SubmitResult,
  UnitValue,
  UserRow,
  VizSpec,
} from "./types";

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args ?? {});
  if (error) throw new Error(friendlyError(error.message));
  return data as T;
}

function friendlyError(msg: string): string {
  if (/JWT|jwt|token/i.test(msg)) return "انتهت الجلسة، يرجى تسجيل الدخول من جديد.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "تعذّر الاتصال بالخادم. تحققي من الاتصال بالإنترنت.";
  return msg;
}

export class AiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function ai<T>(body: Record<string, unknown>, fn = "ai"): Promise<T> {
  const sb = getSupabase();
  const { data: s } = await sb.auth.getSession();
  const token = s.session?.access_token;
  if (!token) throw new AiError("auth", "يلزم تسجيل الدخول");
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${fn}`;
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AiError("network", "تعذّر الاتصال بخدمة الذكاء الاصطناعي");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new AiError(j.error ?? "error", j.message ?? "تعذّر الحصول على رد");
  return j as T;
}

export const api = {
  me: () => rpc<Me>("api_me"),
  orgs: () => rpc<Org[]>("api_orgs"),
  kpis: () => rpc<Kpi[]>("api_kpis"),
  kpiValues: (from: string, to: string, org: string | null) =>
    rpc<KpiValue[]>("api_kpi_values", { p_from: from, p_to: to, p_org: org }),
  kpiByUnit: (period: string, kpi: string, org: string | null) =>
    rpc<UnitValue[]>("api_kpi_by_unit", { p_period: period, p_kpi: kpi, p_org: org }),
  submitBatch: (file: string, rows: Record<string, unknown>[], piiClient: unknown) =>
    rpc<SubmitResult>("api_submit_batch", { p_file_name: file, p_rows: rows, p_pii_client: piiClient }),
  batches: () => rpc<Batch[]>("api_batches"),
  batchRows: (id: string) => rpc<BatchRow[]>("api_batch_rows", { p_batch: id }),
  reviewBatch: (id: string, decision: "approve" | "reject", note: string | null) =>
    rpc<{ status: string; published?: number; superseded?: number }>("api_review_batch", {
      p_batch: id,
      p_decision: decision,
      p_note: note,
    }),
  audit: (limit = 200) => rpc<AuditEvent[]>("api_audit", { p_limit: limit }),
  auditVerify: () => rpc<{ ok: boolean; checked: number; head?: string; broken_at?: number }>("api_audit_verify"),
  users: () => rpc<UserRow[]>("api_users"),
  setRole: (user: string, role: string, grant: boolean) =>
    rpc<UserRow[]>("api_set_role", { p_user: user, p_role: role, p_grant: grant }),
  activateUser: (user: string, roles: string[]) => rpc<UserRow[]>("api_activate_user", { p_user: user, p_roles: roles }),
  setUserStatus: (user: string, status: "active" | "disabled") =>
    rpc<UserRow[]>("api_set_user_status", { p_user: user, p_status: status }),
  syntheticSummary: () => rpc<{ kpi_values: number; datasets: number }>("api_synthetic_summary"),
  deleteSynthetic: (confirm: string) =>
    rpc<{ kpi_values: number; batches: number; datasets: number }>("api_delete_synthetic", { p_confirm: confirm }),

  // flexible datasets
  datasets: () => rpc<DatasetMeta[]>("api_datasets"),
  dataset: (id: string) => rpc<DatasetFull>("api_dataset", { p_id: id, p_limit: 10000 }),
  submitDataset: (name: string, description: string, file: string, columns: string[], rows: Record<string, unknown>[], folder?: string, sheet?: string) =>
    rpc<{ status: string; quarantined: boolean; id?: string; findings?: string[]; columns?: DsColumn[] }>("api_submit_dataset", {
      p_name: name,
      p_description: description,
      p_file: file,
      p_columns: columns,
      p_rows: rows,
      p_attest: true,
      p_folder: folder ?? null,
      p_sheet: sheet ?? null,
    }),
  organizeDataset: (id: string, patch: { name?: string; folder?: string }) =>
    rpc<{ ok: boolean }>("api_organize_dataset", { p_id: id, p_name: patch.name ?? null, p_folder: patch.folder ?? null }),
  renameFolder: (from: string, to: string) => rpc<{ ok: boolean; moved: number }>("api_rename_folder", { p_old: from, p_new: to }),
  reviewDatasets: (ids: string[], decision: "approve" | "reject", note: string | null) =>
    rpc<{ done: number; skipped: number }>("api_review_datasets", { p_ids: ids, p_decision: decision, p_note: note }),
  reviewDataset: (id: string, decision: "approve" | "reject", note: string | null) =>
    rpc<{ status: string }>("api_review_dataset", { p_id: id, p_decision: decision, p_note: note }),
  updateColumn: (id: string, name: string, patch: Partial<DsColumn>) =>
    rpc<DsColumn[]>("api_update_dataset_column", { p_id: id, p_name: name, p_patch: patch }),
  /** Archives (DEC-01): hidden everywhere, restorable from the archive. Nothing is deleted. */
  deleteDataset: (id: string) => rpc<void>("api_delete_dataset", { p_id: id }),
  archive: () => rpc<{ datasets: { id: string; name: string; folder: string | null; rows: number; archived_at: string; archived_by: string | null; reason: string | null; can_restore: boolean }[]; dashboards: { id: string; title: string; archived_at: string; archived_by: string | null; can_restore: boolean }[] }>("api_archive"),
  restoreDataset: (id: string) => rpc<{ ok: boolean }>("api_restore_dataset", { p_id: id }),
  restoreDashboard: (id: string) => rpc<{ ok: boolean }>("api_restore_dashboard", { p_id: id }),
  datasetVersions: (id: string) => rpc<{ version: number; rows: number; columns: number; ops: { k: string; col?: string; count?: number; from?: number }[] | null; restored_from: number | null; at: string; by: string; current: boolean }[]>("api_dataset_versions", { p_id: id }),
  restoreDatasetVersion: (id: string, version: number) => rpc<{ ok: boolean; version: number }>("api_restore_dataset_version", { p_id: id, p_version: version }),
  editDataset: (id: string, ops: unknown[]) => rpc<{ ok: boolean; rows: number; flagged: boolean }>("api_edit_dataset", { p_id: id, p_ops: ops }),
  acceptDatasetEdit: (id: string) => rpc<{ ok: boolean }>("api_accept_dataset_edit", { p_id: id }),
  saveViz: (id: string, viz: VizSpec, source: string) => rpc<void>("api_save_viz", { p_id: id, p_viz: viz, p_source: source }),

  // AI
  conversations: () => rpc<Conversation[]>("api_conversations"),
  conversation: (id: string) =>
    rpc<{ id: string; title: string; scope: AiScope | null; messages: ChatMsg[] }>("api_conversation", { p_id: id }),
  deleteConversation: (id: string) => rpc<void>("api_delete_conversation", { p_id: id }),
  aiStatus: () => ai<{ configured: boolean; model: string; used_today: number; limit: number; allowed: boolean }>({ action: "status" }),
  aiBrief: (org: string | null, period: string | null) =>
    ai<{ text: string; period: string; synthetic: boolean; model: string }>({ action: "brief", org, period }),
  aiChat: (message: string, scope: AiScope, conversationId: string | null) =>
    ai<{ conversation_id: string; reply: string; model: string }>({ action: "chat", message, scope, conversation_id: conversationId }),
  aiViz: (datasetId: string) => ai<{ viz: VizSpec; model: string }>({ action: "viz", dataset_id: datasetId }),
  aiInsight: (dashboardId: string, widgetId: string, refresh = false) =>
    ai<{ text: string; cached: boolean }>({ action: "insight", dashboard_id: dashboardId, widget_id: widgetId, refresh }),
  aiOrganize: (sheet: string, columns: string[], sample: unknown[]) => ai<{ plan: CleanPlan }>({ action: "organize", sheet, columns, sample }),
  widgetConversation: (key: string) =>
    rpc<{ id: string; messages: ChatMsg[] } | null>("api_widget_conversation", { p_key: key }),

  // Cortex (AI chooses among deterministic candidates; never invents numbers)
  cortexCompose: (datasetId: string, questions: unknown[], columns: unknown[]) =>
    ai<{ headline?: string; sections?: import("./cortex/recommend").AiSection[]; notes?: string[] }>({ action: "compose", dataset_id: datasetId, questions, columns }, "cortex"),
  datasetHistory: (id: string) => rpc<{ at: string; actor: string; action: string; detail: Record<string, unknown> }[]>("api_dataset_history", { p_id: id }),
  cortexConsult: (datasetId: string, brief: unknown) =>
    ai<unknown>({ action: "consult", dataset_id: datasetId, brief }, "cortex"),
  cortexOptimize: (dashboardId: string, widgets: unknown[]) =>
    ai<{ proposal: import("./cortex/layout").Proposal }>({ action: "optimize", dashboard_id: dashboardId, widgets }, "cortex"),

  // dashboards
  dashboards: () => rpc<DashboardMeta[]>("api_dashboards"),
  dashboard: (id: string, mode: "view" | "edit" = "view") => rpc<Dashboard>("api_dashboard", { p_id: id, p_mode: mode }),
  homeDashboard: () => rpc<string | null>("api_home_dashboard"),
  createDashboard: (title: string) => rpc<string>("api_create_dashboard", { p_title: title }),
  saveDashboard: (id: string, title: string, description: string, layout: unknown[], version: number) =>
    rpc<{ version: number; status: string }>("api_save_dashboard", { p_id: id, p_title: title, p_description: description, p_layout: layout, p_version: version }),
  publishDashboard: (id: string) => rpc<{ status: string }>("api_publish_dashboard", { p_id: id }),
  setHome: (id: string) => rpc<void>("api_set_home", { p_id: id }),
  deleteDashboard: (id: string) => rpc<void>("api_delete_dashboard", { p_id: id }),
};
