export type RoleName =
  | "executive_viewer"
  | "report_editor"
  | "data_steward"
  | "approver"
  | "platform_admin"
  | "auditor";

export type Me = { user_id: string; email: string | null; full_name: string | null; status: "pending" | "active" | "disabled"; roles: RoleName[] };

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

export type UserRow = { user_id: string; email: string; name: string | null; created_at: string; status: "pending" | "active" | "disabled"; roles: RoleName[] };

export type SubmitResult = {
  batch_id: string;
  status: "submitted" | "rejected";
  quarantined: boolean;
  findings?: string[];
  errors: { row: number; messages: string[] }[];
  error_count?: number;
};

export type ColType = "number" | "date" | "category" | "text" | "empty";
export type Direction = "higher" | "lower" | "target" | "neutral" | "undefined";
export type ColRole = "measure" | "dimension" | "time" | "identifier" | "target" | "text";
/** Column metadata. `type` comes from the server; the rest are user-confirmed overrides (originals untouched). */
export type DsColumn = {
  name: string; type: ColType; distinct?: number; filled?: number;
  display?: string; role?: ColRole; semantic?: string; unit?: string; direction?: Direction; target?: number; confirmed?: boolean;
};

export type DatasetMeta = {
  id: string;
  name: string;
  description: string | null;
  file: string | null;
  /** Folder = the workbook it came from, unless someone moved it. */
  folder: string;
  sheet: string | null;
  modified?: boolean;
  edited_at?: string | null;
  edited_by?: string | null;
  can_accept_edit?: boolean;
  can_delete?: boolean;
  status: "submitted" | "published" | "rejected";
  rows: number;
  columns: DsColumn[];
  synthetic: boolean;
  created_at: string;
  created_by: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  note: string | null;
  has_viz: boolean;
  mine: boolean;
  can_review: boolean;
};

export type VisualType =
  | "kpi" | "line" | "area" | "bar" | "lollipop" | "stacked_bar" | "donut" | "treemap"
  | "scatter" | "heatmap" | "histogram" | "box" | "gauge" | "bullet" | "progress" | "table";
export type Agg = "sum" | "avg" | "count" | "min" | "max";
export type ColorZone = { to: number; color: string; label?: string };
export type ColorSpec = { mode: "auto" | "single" | "zones"; color?: string; zones?: ColorZone[] };
export type Recommendation = { source: "engine" | "ai" | "user"; score?: number; reasons?: string[]; alternatives?: VisualType[]; limitations?: string[] };
export type Visual = {
  type: VisualType; title: string; subtitle?: string; x?: string; y?: string; group?: string; agg?: Agg;
  sort?: "asc" | "desc" | "none"; limit?: number; why: string;
  min?: number; max?: number; target?: number; direction?: Direction;
  colors?: ColorSpec; labels?: boolean; rec?: Recommendation;
  /** Gauge look: classic needle dial, arc with a pointer marker, progress ring, or a straight scale. */
  gaugeStyle?: GaugeStyle;
  /** KPI as a share of records: % of rows where `column` equals `value` (e.g. نسبة «Active»). */
  share?: { column: string; value: string };
  /** Values removed from this chart only (x categories or group names); the data itself is untouched. */
  hide?: string[];
  /** Annotations drawn on line/bar charts: average line, peak & low markers, target line. Unset = defaults. */
  marks?: { avg?: boolean; extremes?: boolean; target?: boolean };
};
export type GaugeStyle = "dial" | "pointer" | "ring" | "linear";
export type VizSpec = { headline: string; visuals: Visual[] };

export type DatasetFull = {
  id: string;
  name: string;
  description: string | null;
  status: DatasetMeta["status"];
  synthetic: boolean;
  columns: DsColumn[];
  rows_count: number;
  viz: VizSpec | null;
  viz_source: string | null;
  viz_at: string | null;
  created_at: string;
  rows: Record<string, string | number | null>[];
  /** Stable row numbers (same order as rows) used for editing. */
  row_nos?: number[];
  modified?: boolean;
};

export type Conversation = { id: string; title: string; scope: AiScope | null; updated_at: string };
export type AiScope =
  | { type: "kpi"; org: string | null; period: string | null }
  | { type: "dataset"; id: string }
  | { type: "widget"; key: string; dashboard_id: string; widget_id: string };
export type ChatMsg = { role: "user" | "assistant"; content: string; at?: string };

export type WidgetSize = "s" | "m" | "l" | "full";
export type Widget =
  | { id: string; kind: "section"; title: string; size: "full" }
  | { id: string; kind: "chart"; dataset_id: string; size: WidgetSize; visual: Visual; orig?: Visual };
export type DashboardMeta = {
  id: string; title: string; description: string | null; status: "draft" | "published" | "changed";
  is_home: boolean; updated_at: string; published_at: string | null; widgets: number; can_edit: boolean; can_publish: boolean;
};
export type Dashboard = {
  id: string; title: string; description: string | null; layout: Widget[]; status: DashboardMeta["status"];
  is_home: boolean; version?: number; mode: "view" | "edit" | "preview"; can_publish?: boolean; can_edit?: boolean;
  published_at?: string | null; updated_at?: string;
};
export type CleanPlan = {
  dataset_name?: string; description?: string; rename?: Record<string, string>; drop_columns?: string[];
  drop_rows_where_first_contains?: string[]; unpivot?: { id_columns?: string[]; variable_name?: string; value_name?: string }; notes?: string[];
};
