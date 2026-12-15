"use client";

import { Fragment, useState } from "react";
import { Copy, Eye, EyeOff, FileJson, FileSpreadsheet, History, UserSearch } from "lucide-react";
import { DropdownMenu, type DropdownMenuOption } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";
import { formatRoleLabel, ROLE_LABELS, type RoleCode } from "@/lib/auth/roles";
import type { AuditCategoryFilter, AuditLogRecord, AuditQueryResult } from "@/lib/audit-query";

const ENTITY_LABELS: Record<string, string> = {
  user: "User Account",
  driver: "Driver",
  vehicle: "Vehicle",
  department: "Department / Unit",
  uhas_location: "Campus Point",
  daily_shift: "Daily Shift",
  trip: "Trip",
  trip_breadcrumbs: "GPS Breadcrumbs",
  fuel_entry: "Fuel Entry",
  maintenance_entry: "Expense / Maintenance",
  anomaly_flag: "Anomaly Flag",
  alert: "Alert",
  auth_session: "Authentication",
  audit_log: "Audit Trail",
  report: "Management Report",
  media: "Private Media",
  system_job: "System Job",
};

const FIELD_LABELS: Record<string, string> = {
  full_name: "Full Name",
  phone_number: "Phone Number",
  staff_id: "Staff ID",
  email: "Email",
  gender: "Gender",
  role: "Role",
  department_id: "Department ID",
  account_status: "Account Status",
  is_disabled: "Account Disabled",
  license_number: "License Number",
  license_class: "License Class",
  license_expiry_date: "License Expiry",
  registration_number: "Registration Number",
  chassis_number: "Chassis / VIN",
  assigned_driver_id: "Assigned Driver ID",
  assigned_department_id: "Assigned Department ID",
  current_odometer_km: "Current Odometer (km)",
  odometer_status: "Odometer Status",
  approval_status: "Approval Status",
  review_note: "Review Note",
  driver_explanation: "Driver Explanation",
  start_place_name: "Start Point",
  end_place_name: "Destination",
  start_odometer_km: "Start Odometer (km)",
  end_odometer_km: "End Odometer (km)",
  official_distance_km: "Official Distance (km)",
  gps_checkpoint_distance_km: "GPS Distance (km)",
  gps_breadcrumb_distance_km: "Breadcrumb Distance (km)",
  litres_normalized: "Litres (Normalized)",
  total_cost: "Total Cost (GHS)",
  is_full_tank: "Full Tank",
  computed_km_per_litre: "Computed km/L",
  work_type: "Work / Expense Type",
  workshop_name: "Workshop / Vendor",
  parts_replaced: "Parts / Items",
  next_service_due_date_set: "Next Service Date",
  next_service_due_km_set: "Next Service (km)",
  is_read: "Marked Read",
  object_key: "Storage Key",
  mime_type: "MIME Type",
  byte_size: "File Size (bytes)",
  exported_rows: "Exported Rows",
  total_matching: "Total Matching Rows",
  http_status: "HTTP Status",
  attempted_email: "Attempted Email",
  revoke_other_sessions: "Revoked Other Sessions",
};

const IGNORED_DIFF_KEYS = new Set(["updated_at", "created_at", "server_received_at"]);

interface DiffEntry {
  field: string;
  label: string;
  before: string;
  after: string;
}

function formatFieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return key
    .split("_")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function formatActorRoleDisplay(role: string | null): string {
  if (!role || role === "anonymous") return "Unauthenticated";
  if (role === "system") return "System Scheduler";
  return formatRoleLabel(role);
}

function formatActorNameDisplay(row: AuditLogRecord): string {
  if (row.actor_name) return row.actor_name;
  if (row.actor_role === "system") return "System Scheduler";
  return "Unauthenticated";
}

function formatVal(value: unknown): string {
  if (value === null || value === undefined || value === "") return "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function computeFieldDiffs(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
): DiffEntry[] {
  const b = before && typeof before === "object" ? before : {};
  const a = after && typeof after === "object" ? after : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).filter(
    (k) => !IGNORED_DIFF_KEYS.has(k)
  );

  const diffs: DiffEntry[] = [];
  for (const key of keys) {
    const bStr = formatVal(b[key]);
    const aStr = formatVal(a[key]);
    if (before && after && bStr === aStr) continue;
    diffs.push({ field: key, label: formatFieldLabel(key), before: bStr, after: aStr });
  }
  return diffs;
}

function summarizeRecord(row: AuditLogRecord): string {
  const after = row.after_data && typeof row.after_data === "object" ? row.after_data : null;
  const before = row.before_data && typeof row.before_data === "object" ? row.before_data : null;
  const primary = after || before;

  if (row.action === "AUDIT_LOG_EXPORT" && after) {
    return `Exported ${after.exported_rows ?? 0} rows (${String(after.format || "csv").toUpperCase()})`;
  }
  if (row.action === "REPORT_EXPORT" && after) {
    return `${String(after.format || "xlsx").toUpperCase()} report (${after.from || "start"} to ${after.to || "today"})`;
  }
  if (row.action === "AUTH_SIGN_IN" && after) {
    return `Signed in: ${(after.email as string) || (after.full_name as string) || "verified account"}`;
  }
  if (row.action === "AUTH_SIGN_IN_FAILED" && after) {
    return `Failed sign-in for ${(after.email as string) || "unknown email"} (HTTP ${after.http_status ?? 401})`;
  }
  if (row.action === "AUTH_SIGN_OUT" && after) {
    return `Signed out: ${(after.email as string) || (after.full_name as string) || "session ended"}`;
  }
  if (row.action === "AUTH_SIGN_UP_BLOCKED" && after) {
    return `Blocked public sign-up (${(after.attempted_email as string) || (after.path as string) || "endpoint"})`;
  }
  if (row.action === "MEDIA_UPLOAD" && after) {
    return `${String(after.purpose || "media").replaceAll("_", " ")} (${after.mime_type || "image"}, ${after.byte_size ?? 0} B)`;
  }

  const label =
    (primary?.full_name as string) ||
    (primary?.registration_number as string) ||
    (primary?.title as string) ||
    (primary?.name as string) ||
    (primary?.email as string) ||
    (primary?.description as string) ||
    null;

  if (before && after) {
    const changedFields = computeFieldDiffs(before, after).map((d) => d.label);
    if (changedFields.length > 0) {
      const preview = changedFields.slice(0, 3).join(", ");
      const extra = changedFields.length > 3 ? ` +${changedFields.length - 3} more` : "";
      return label ? `${label} (${preview}${extra})` : `Changed: ${preview}${extra}`;
    }
  }

  if (label) {
    const extraRole = primary?.role ? ` (${formatRoleLabel(String(primary.role))})` : "";
    const extraCost = primary?.cost !== undefined && primary?.cost !== null ? ` (GHS ${primary.cost})` : "";
    return `${label}${extraRole}${extraCost}`;
  }

  return row.entity_id ? `Record ${row.entity_id.slice(0, 8)}...` : "System event";
}

function actionBadgeStyle(action: string): { background: string; color: string; borderColor: string } {
  const upper = action.toUpperCase();
  if (
    upper.includes("ARCHIVE") ||
    upper.includes("LOCK") ||
    upper.includes("REJECT") ||
    upper.includes("DELETE") ||
    upper.includes("FAILED") ||
    upper.includes("BLOCKED")
  ) {
    return { background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" };
  }
  if (
    upper.includes("UPDATE") ||
    upper.includes("CORRECTION") ||
    upper.includes("RESOLVE") ||
    upper.includes("DISMISS") ||
    upper.includes("FLAG") ||
    upper.includes("PASSWORD") ||
    upper.includes("EXPORT")
  ) {
    return { background: "#fdfae6", color: "#7a5c00", borderColor: "rgba(212, 177, 6, 0.4)" };
  }
  return { background: "#eef8f1", color: "#023c14", borderColor: "rgba(14, 116, 59, 0.22)" };
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const CATEGORY_TABS: Array<{ key: "" | AuditCategoryFilter; label: string }> = [
  { key: "", label: "All Events" },
  { key: "security", label: "Auth & Security" },
  { key: "reviews", label: "Approvals & Reviews" },
  { key: "changes", label: "Account & Record Edits" },
  { key: "operations", label: "Fleet Operations" },
];

export function AuditLogsViewer({ initialData }: { initialData: AuditQueryResult }) {
  const [data, setData] = useState<AuditQueryResult>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [role, setRole] = useState("");
  const [category, setCategory] = useState<"" | AuditCategoryFilter>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [limit, setLimit] = useState(50);

  const [scopedActor, setScopedActor] = useState<{ id: string; label: string } | null>(null);
  const [scopedEntity, setScopedEntity] = useState<{ id: string; type: string } | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  interface QueryOverride {
    q?: string;
    action?: string;
    entityType?: string;
    role?: string;
    category?: "" | AuditCategoryFilter;
    from?: string;
    to?: string;
    limit?: number;
    actorId?: string | null;
    entityId?: string | null;
  }

  function buildParams(page = 1, override?: QueryOverride, extra?: Record<string, string>) {
    const params = new URLSearchParams();
    const effLimit = override?.limit ?? limit;
    const effQ = (override?.q !== undefined ? override.q : q).trim();
    const effAction = override?.action !== undefined ? override.action : action;
    const effEntityType = override?.entityType !== undefined ? override.entityType : entityType;
    const effRole = override?.role !== undefined ? override.role : role;
    const effCategory = override?.category !== undefined ? override.category : category;
    const effFrom = override?.from !== undefined ? override.from : from;
    const effTo = override?.to !== undefined ? override.to : to;
    const effActorId = override?.actorId !== undefined ? override.actorId : scopedActor?.id ?? null;
    const effEntityId = override?.entityId !== undefined ? override.entityId : scopedEntity?.id ?? null;

    params.set("page", String(page));
    params.set("limit", String(effLimit));
    if (effQ) params.set("q", effQ);
    if (effAction) params.set("action", effAction);
    if (effEntityType) params.set("entity_type", effEntityType);
    if (effRole) params.set("role", effRole);
    if (effCategory) params.set("category", effCategory);
    if (effFrom) params.set("from", effFrom);
    if (effTo) params.set("to", effTo);
    if (effActorId) params.set("actor_id", effActorId);
    if (effEntityId) params.set("entity_id", effEntityId);

    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        params.set(k, v);
      }
    }
    return params.toString();
  }

  async function fetchLogs(nextPage = 1, override?: QueryOverride) {
    setLoading(true);
    setError(null);
    try {
      const qs = buildParams(nextPage, override);
      const res = await fetch(`/api/v1/audit-logs?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not load audit trail.");
        return;
      }
      setData(json);
      setExpandedId(null);
    } catch {
      setError("Network error while loading audit trail.");
    } finally {
      setLoading(false);
    }
  }

  function handleFilterSubmit(e: React.FormEvent) {
    e.preventDefault();
    fetchLogs(1);
  }

  function handleCategoryChange(nextCategory: "" | AuditCategoryFilter) {
    setCategory(nextCategory);
    fetchLogs(1, { category: nextCategory });
  }

  function handleLimitChange(nextLimit: number) {
    setLimit(nextLimit);
    fetchLogs(1, { limit: nextLimit });
  }

  function handleDrillActor(row: AuditLogRecord) {
    if (!row.actor_id) return;
    const next = { id: row.actor_id, label: formatActorNameDisplay(row) };
    setScopedActor(next);
    fetchLogs(1, { actorId: next.id });
  }

  function handleDrillEntity(row: AuditLogRecord) {
    if (!row.entity_id) return;
    const next = { id: row.entity_id, type: row.entity_type };
    setScopedEntity(next);
    fetchLogs(1, { entityId: next.id, entityType: row.entity_type });
    setEntityType(row.entity_type);
  }

  function handleReset() {
    setQ("");
    setAction("");
    setEntityType("");
    setRole("");
    setCategory("");
    setFrom("");
    setTo("");
    setScopedActor(null);
    setScopedEntity(null);
    fetchLogs(1, {
      q: "",
      action: "",
      entityType: "",
      role: "",
      category: "",
      from: "",
      to: "",
      actorId: null,
      entityId: null,
    });
  }

  async function handleCopyId(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      setTimeout(() => setCopiedId((curr) => (curr === value ? null : curr)), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  const csvExportHref = `/api/v1/audit-logs?${buildParams(1, undefined, { format: "csv", limit: "5000" })}`;
  const jsonExportHref = `/api/v1/audit-logs?${buildParams(1, undefined, { format: "json", limit: "5000" })}`;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section className="grid" aria-label="Audit trail summary">
        <div className="card">
          <div className="muted">Total recorded events</div>
          <div className="stat-value num">{data.summary.total_events}</div>
        </div>
        <div className="card">
          <div className="muted">Last 24 hours</div>
          <div className="stat-value num">{data.summary.last_24h}</div>
        </div>
        <div className="card">
          <div className="muted">Auth &amp; security events</div>
          <div className="stat-value num">{data.summary.security_events}</div>
        </div>
        <div className="card">
          <div className="muted">Approvals &amp; reviews</div>
          <div className="stat-value num">{data.summary.reviews_count}</div>
        </div>
      </section>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div>
            <div className="row" style={{ gap: 8, marginBottom: 4 }}>
              <h2 style={{ margin: 0 }}>Immutable Audit Trail</h2>
              <span className="badge">Append-only database protected</span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
              Every sign-in, password update, account edit, approval, export, campus point change, and daily record is
              permanently logged and protected by a PostgreSQL immutability trigger.
            </p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading}
              onClick={() => fetchLogs(data.page)}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <DropdownMenu
              ariaLabel="Export audit trail"
              options={[
                {
                  label: "Export CSV",
                  Icon: <FileSpreadsheet size={15} />,
                  onClick: () => {
                    window.location.assign(csvExportHref);
                  },
                },
                {
                  label: "Export JSON",
                  Icon: <FileJson size={15} />,
                  onClick: () => {
                    window.location.assign(jsonExportHref);
                  },
                },
              ]}
            >
              Export
            </DropdownMenu>
          </div>
        </div>

        <div className="row" style={{ gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.key || "all"}
              type="button"
              className={`nav-pill ${category === tab.key ? "nav-pill-active" : ""}`}
              disabled={loading}
              onClick={() => handleCategoryChange(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(scopedActor || scopedEntity) && (
          <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            {scopedActor && (
              <span className="badge" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                Actor history: {scopedActor.label}
                <button
                  type="button"
                  aria-label="Clear actor filter"
                  onClick={() => {
                    setScopedActor(null);
                    fetchLogs(1, { actorId: null });
                  }}
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    fontWeight: 700,
                    padding: "0 2px",
                    color: "inherit",
                  }}
                >
                  ×
                </button>
              </span>
            )}
            {scopedEntity && (
              <span className="badge" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                Record history: {ENTITY_LABELS[scopedEntity.type] || scopedEntity.type} ({scopedEntity.id.slice(0, 8)}...)
                <button
                  type="button"
                  aria-label="Clear record filter"
                  onClick={() => {
                    setScopedEntity(null);
                    fetchLogs(1, { entityId: null });
                  }}
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    fontWeight: 700,
                    padding: "0 2px",
                    color: "inherit",
                  }}
                >
                  ×
                </button>
              </span>
            )}
          </div>
        )}

        <form onSubmit={handleFilterSubmit}>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-q">Search actor, email, ID, IP, client, or change data</label>
              <input
                id="au-q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-action">Action</label>
              <SelectMenu
                id="au-action"
                value={action}
                onChange={setAction}
                options={[
                  { value: "", label: "All actions" },
                  ...data.facets.actions.map((act) => ({
                    value: act,
                    label: act.replaceAll("_", " "),
                  })),
                ]}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-entity">Entity Type</label>
              <SelectMenu
                id="au-entity"
                value={entityType}
                onChange={setEntityType}
                options={[
                  { value: "", label: "All entities" },
                  ...data.facets.entity_types.map((ent) => ({
                    value: ent,
                    label: ENTITY_LABELS[ent] || ent.replaceAll("_", " "),
                  })),
                ]}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-role">Actor Role</label>
              <SelectMenu
                id="au-role"
                value={role}
                onChange={setRole}
                options={[
                  { value: "", label: "All roles" },
                  ...(Object.keys(ROLE_LABELS) as RoleCode[]).map((r) => ({
                    value: r,
                    label: ROLE_LABELS[r],
                  })),
                  { value: "system", label: "System Scheduler" },
                  { value: "anonymous", label: "Unauthenticated" },
                ]}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-from">From Date</label>
              <DatePicker id="au-from" value={from} onChange={setFrom} placeholder="Select start date" />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-to">To Date</label>
              <DatePicker id="au-to" value={to} onChange={setTo} placeholder="Select end date" />
            </div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Filtering..." : "Apply filters"}
            </button>
            <button className="btn btn-secondary" type="button" disabled={loading} onClick={handleReset}>
              Reset
            </button>
            <div className="row" style={{ marginLeft: "auto", gap: 10 }}>
              <label htmlFor="au-limit" className="muted" style={{ fontSize: "0.82rem" }}>
                Rows per page
              </label>
              <SelectMenu
                id="au-limit"
                compact
                value={String(limit)}
                onChange={(val) => handleLimitChange(Number(val))}
                options={[
                  { value: "25", label: "25" },
                  { value: "50", label: "50" },
                  { value: "100", label: "100" },
                ]}
              />
              <span className="muted" style={{ fontSize: "0.84rem" }}>
                Showing <strong>{data.audit_logs.length}</strong> of <strong>{data.total}</strong> matching events
              </span>
            </div>
          </div>
        </form>
      </div>

      {error && (
        <div className="card status-banner-error">
          <p className="error" style={{ margin: 0 }}>
            {error}
          </p>
        </div>
      )}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity &amp; Change Summary</th>
                <th>IP</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {data.audit_logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No audit events match your current filters.
                  </td>
                </tr>
              ) : (
                data.audit_logs.map((row) => {
                  const isExpanded = expandedId === row.id;
                  const diffs = isExpanded ? computeFieldDiffs(row.before_data, row.after_data) : [];
                  const badgeTone = actionBadgeStyle(row.action);

                  return (
                    <Fragment key={row.id}>
                      <tr style={isExpanded ? { background: "var(--bg-surface-subtle)" } : undefined}>
                        <td className="num" style={{ whiteSpace: "nowrap", fontSize: "0.82rem" }}>
                          {formatTimestamp(row.occurred_at)}
                        </td>
                        <td>
                          <strong>{formatActorNameDisplay(row)}</strong>
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {formatActorRoleDisplay(row.actor_role)}
                            {row.actor_email ? ` · ${row.actor_email}` : ""}
                          </div>
                        </td>
                        <td>
                          <span
                            className="badge"
                            style={{
                              background: badgeTone.background,
                              color: badgeTone.color,
                              borderColor: badgeTone.borderColor,
                            }}
                          >
                            {row.action.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td>
                          <strong>{ENTITY_LABELS[row.entity_type] || row.entity_type.replaceAll("_", " ")}</strong>
                          <div className="muted" style={{ fontSize: "0.82rem" }}>
                            {summarizeRecord(row)}
                          </div>
                        </td>
                        <td style={{ whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                          {row.ip_address ? <code>{row.ip_address}</code> : <span className="muted">Local / Internal</span>}
                        </td>
                        <td>
                          <DropdownMenu
                            ariaLabel={`Actions for audit event ${row.id}`}
                            options={[
                              {
                                label: isExpanded ? "Hide details" : "Inspect diff",
                                Icon: isExpanded ? <EyeOff size={15} /> : <Eye size={15} />,
                                onClick: () => {
                                  setExpandedId(isExpanded ? null : row.id);
                                  setShowRawJson(false);
                                },
                              },
                              ...(row.entity_id
                                ? ([
                                    {
                                      label: "Record history",
                                      Icon: <History size={15} />,
                                      onClick: () => handleDrillEntity(row),
                                    },
                                    {
                                      label: copiedId === row.entity_id ? "ID copied" : "Copy record ID",
                                      Icon: <Copy size={15} />,
                                      onClick: () => {
                                        void handleCopyId(row.entity_id!);
                                      },
                                    },
                                  ] satisfies DropdownMenuOption[])
                                : []),
                              ...(row.actor_id
                                ? ([
                                    {
                                      label: "Actor activity",
                                      Icon: <UserSearch size={15} />,
                                      onClick: () => handleDrillActor(row),
                                    },
                                  ] satisfies DropdownMenuOption[])
                                : []),
                            ]}
                          >
                            Actions
                          </DropdownMenu>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr>
                          <td colSpan={6} style={{ background: "#f7faf8", padding: "16px 18px" }}>
                            <div
                              className="row"
                              style={{ justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}
                            >
                              <div style={{ fontSize: "0.82rem" }}>
                                <strong>Event #{row.id}</strong> &middot; Record ID:{" "}
                                <code>{row.entity_id || "None"}</code>
                                {row.entity_id && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{ marginLeft: 8, padding: "2px 8px", fontSize: "0.72rem" }}
                                    onClick={() => handleCopyId(row.entity_id!)}
                                  >
                                    {copiedId === row.entity_id ? "Copied" : "Copy ID"}
                                  </button>
                                )}
                                {row.ip_address ? (
                                  <>
                                    {" "}
                                    &middot; IP: <code>{row.ip_address}</code>
                                  </>
                                ) : null}
                              </div>
                              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                                {row.entity_id && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{ padding: "4px 10px", fontSize: "0.76rem" }}
                                    onClick={() => handleDrillEntity(row)}
                                  >
                                    Record history
                                  </button>
                                )}
                                {row.actor_id && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{ padding: "4px 10px", fontSize: "0.76rem" }}
                                    onClick={() => handleDrillActor(row)}
                                  >
                                    Actor activity
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: "4px 10px", fontSize: "0.76rem" }}
                                  onClick={() => setShowRawJson((v) => !v)}
                                >
                                  {showRawJson ? "Show field diff" : "Show raw JSON"}
                                </button>
                              </div>
                            </div>

                            {row.user_agent && (
                              <div className="muted" style={{ fontSize: "0.76rem", marginBottom: 12 }}>
                                Client: <code>{row.user_agent}</code>
                              </div>
                            )}

                            {showRawJson ? (
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                                  gap: 12,
                                }}
                              >
                                <div>
                                  <strong style={{ display: "block", fontSize: "0.8rem", marginBottom: 6 }}>
                                    Before snapshot
                                  </strong>
                                  <pre
                                    style={{
                                      margin: 0,
                                      padding: 12,
                                      borderRadius: 10,
                                      background: "#ffffff",
                                      border: "1px solid var(--border-hairline)",
                                      fontSize: "0.76rem",
                                      overflowX: "auto",
                                    }}
                                  >
                                    {row.before_data ? JSON.stringify(row.before_data, null, 2) : "null"}
                                  </pre>
                                </div>
                                <div>
                                  <strong style={{ display: "block", fontSize: "0.8rem", marginBottom: 6 }}>
                                    After snapshot
                                  </strong>
                                  <pre
                                    style={{
                                      margin: 0,
                                      padding: 12,
                                      borderRadius: 10,
                                      background: "#ffffff",
                                      border: "1px solid var(--border-hairline)",
                                      fontSize: "0.76rem",
                                      overflowX: "auto",
                                    }}
                                  >
                                    {row.after_data ? JSON.stringify(row.after_data, null, 2) : "null"}
                                  </pre>
                                </div>
                              </div>
                            ) : diffs.length === 0 ? (
                              <p className="muted" style={{ margin: 0 }}>
                                No field-level changes were attached to this event.
                              </p>
                            ) : (
                              <div className="table-wrap">
                                <table style={{ background: "#ffffff", borderRadius: 10 }}>
                                  <thead>
                                    <tr>
                                      <th>Field</th>
                                      <th>Before</th>
                                      <th>After</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {diffs.map((d) => (
                                      <tr key={d.field}>
                                        <td>
                                          <strong>{d.label}</strong>
                                          <div className="muted" style={{ fontSize: "0.72rem" }}>
                                            <code>{d.field}</code>
                                          </div>
                                        </td>
                                        <td style={{ color: "#7a5c00", fontSize: "0.82rem" }}>{d.before}</td>
                                        <td style={{ color: "#023c14", fontWeight: 600, fontSize: "0.82rem" }}>
                                          {d.after}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data.total_pages > 1 && (
          <div
            className="row"
            style={{
              justifyContent: "space-between",
              marginTop: 16,
              paddingTop: 14,
              borderTop: "1px solid var(--border-hairline)",
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading || data.page <= 1}
              onClick={() => fetchLogs(data.page - 1)}
            >
              &larr; Previous
            </button>
            <span className="muted num" style={{ fontSize: "0.86rem" }}>
              Page <strong>{data.page}</strong> of <strong>{data.total_pages}</strong>
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading || data.page >= data.total_pages}
              onClick={() => fetchLogs(data.page + 1)}
            >
              Next &rarr;
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
