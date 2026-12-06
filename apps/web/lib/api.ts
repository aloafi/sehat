import { getSupabase } from "./supabase";
import type {
  AuditEvent,
  Batch,
  BatchRow,
  Kpi,
  KpiValue,
  Me,
  Org,
  SubmitResult,
  UnitValue,
  UserRow,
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
};
