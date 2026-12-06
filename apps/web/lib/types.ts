export type RoleName =
  | "executive_viewer"
  | "report_editor"
  | "data_steward"
  | "approver"
  | "platform_admin"
  | "auditor";

export type Me = { user_id: string; email: string | null; full_name: string | null; roles: RoleName[] };

export type Org = { code: string; name: string; type: "cluster" | "hospital"; parent: string | null; region: string | null };

export type Kpi = {
  code: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: "percent" | "count" | "days" | "minutes" | "per_1000" | "score";
  additivity: "additive" | "semi_additive" | "ratio" | "non_additive";
  direction: "higher_better" | "lower_better";
  target: number | null;
  decimals: number;
  numerator: string | null;
  denominator: string | null;
  owner: string | null;
  version: number;
};

export type KpiValue = {
  kpi: string;
  period: string; // YYYY-MM
  value: number | null;
  suppressed: boolean;
  synthetic: boolean;
  units: number;
  not_aggregable: boolean;
};

export type UnitValue = {
  org: string;
  name: string;
  parent: string | null;
  value: number | null;
  suppressed: boolean;
  synthetic: boolean;
};

export type Batch = {
  id: string;
  file: string;
  status: "submitted" | "published" | "rejected";
  rows: number;
  errors: number;
  created_at: string;
  created_by: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  note: string | null;
  synthetic: boolean;
  pii: string[] | null;
  error_list: { row: number; messages: string[] }[] | null;
  mine: boolean;
  can_review: boolean;
};

export type BatchRow = {
  row: number;
  kpi: string;
  org: string;
  period: string;
  numerator: number | null;
  denominator: number | null;
  value: number | null;
};

export type AuditEvent = {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  payload: Record<string, unknown> | null;
  hash: string;
};

export type UserRow = { user_id: string; email: string; name: string | null; created_at: string; roles: RoleName[] };

export type SubmitResult = {
  batch_id: string;
  status: "submitted" | "rejected";
  quarantined: boolean;
  findings?: string[];
  errors: { row: number; messages: string[] }[];
  error_count?: number;
};
