"use client";

import { Fragment, useState } from "react";
import { formatRoleLabel, ROLE_LABELS, type RoleCode } from "@/lib/auth/roles";
import type { AuditLogRecord, AuditQueryResult } from "@/lib/audit-query";

const ENTITY_LABELS: Record<string, string> = {
  user: "User Account",
  driver: "Driver",
  vehicle: "Vehicle",
  department: "Department / Unit",
  uhas_location: "Campus Point",
  daily_shift: "Daily Shift",
  trip: "Trip",
  fuel_entry: "Fuel Entry",
  maintenance_entry: "Expense / Maintenance",
  anomaly_flag: "Anomaly Flag",
  alert: "Alert",
};

const IGNORED_DIFF_KEYS = new Set(["updated_at", "created_at", "server_received_at"]);

interface DiffEntry {
  field: string;
  before: string;
  after: string;
}

function formatVal(value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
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
    diffs.push({ field: key, before: bStr, after: aStr });
  }
  return diffs;
}

function summarizeRecord(row: AuditLogRecord): string {
  const after = row.after_data && typeof row.after_data === "object" ? row.after_data : null;
  const before = row.before_data && typeof row.before_data === "object" ? row.before_data : null;
  const primary = after || before;

  const label =
    (primary?.full_name as string) ||
    (primary?.registration_number as string) ||
    (primary?.name as string) ||
    (primary?.email as string) ||
    (primary?.description as string) ||
    null;

  if (before && after) {
    const changedFields = computeFieldDiffs(before, after).map((d) => d.field.replaceAll("_", " "));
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
  if (upper.includes("ARCHIVE") || upper.includes("LOCK") || upper.includes("REJECT") || upper.includes("DELETE")) {
    return { background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" };
  }
  if (upper.includes("UPDATE") || upper.includes("CORRECTION") || upper.includes("RESOLVE") || upper.includes("FLAG")) {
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

export function AuditLogsViewer({ initialData }: { initialData: AuditQueryResult }) {
  const [data, setData] = useState<AuditQueryResult>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [role, setRole] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  function buildParams(page = 1, extra?: Record<string, string>) {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "50");
    if (q.trim()) params.set("q", q.trim());
    if (action) params.set("action", action);
    if (entityType) params.set("entity_type", entityType);
    if (role) params.set("role", role);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        params.set(k, v);
      }
    }
    return params.toString();
  }

  async function fetchLogs(nextPage = 1, overrideQuery?: string) {
    setLoading(true);
    setError(null);
    try {
      const qs = overrideQuery ?? buildParams(nextPage);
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

  function handleReset() {
    setQ("");
    setAction("");
    setEntityType("");
    setRole("");
    setFrom("");
    setTo("");
    fetchLogs(1, "page=1&limit=50");
  }

  const csvExportHref = `/api/v1/audit-logs?${buildParams(1, { format: "csv", limit: "200" })}`;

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
          <div className="muted">Account &amp; security events</div>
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
              Every account change, approval, vehicle assignment, campus point edit, and daily record is permanently
              logged and cannot be altered or deleted.
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading}
              onClick={() => fetchLogs(data.page)}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <a className="btn" href={csvExportHref}>
              Export CSV
            </a>
          </div>
        </div>

        <form onSubmit={handleFilterSubmit}>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-q">Search actor, email, ID, IP, or change data</label>
              <input
                id="au-q"
                placeholder="e.g. name, plate, email, or UUID..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-action">Action</label>
              <select id="au-action" value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="">All actions</option>
                {data.facets.actions.map((act) => (
                  <option key={act} value={act}>
                    {act.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-entity">Entity Type</label>
              <select id="au-entity" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
                <option value="">All entities</option>
                {data.facets.entity_types.map((ent) => (
                  <option key={ent} value={ent}>
                    {ENTITY_LABELS[ent] || ent.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-role">Actor Role</label>
              <select id="au-role" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="">All roles</option>
                {(Object.keys(ROLE_LABELS) as RoleCode[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-from">From Date</label>
              <input id="au-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="au-to">To Date</label>
              <input id="au-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Filtering..." : "Apply filters"}
            </button>
            <button className="btn btn-secondary" type="button" disabled={loading} onClick={handleReset}>
              Reset
            </button>
            <span className="muted" style={{ marginLeft: "auto", fontSize: "0.84rem" }}>
              Showing <strong>{data.audit_logs.length}</strong> of <strong>{data.total}</strong> matching events
            </span>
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
                          <strong>{row.actor_name || "System"}</strong>
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {formatRoleLabel(row.actor_role)}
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
                          {row.ip_address ? <code>{row.ip_address}</code> : <span className="muted">-</span>}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                            onClick={() => {
                              setExpandedId(isExpanded ? null : row.id);
                              setShowRawJson(false);
                            }}
                          >
                            {isExpanded ? "Hide" : "Inspect"}
                          </button>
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
                                <code>{row.entity_id || "-"}</code>
                                {row.ip_address ? (
                                  <>
                                    {" "}
                                    &middot; IP: <code>{row.ip_address}</code>
                                  </>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: "4px 10px", fontSize: "0.76rem" }}
                                onClick={() => setShowRawJson((v) => !v)}
                              >
                                {showRawJson ? "Show field diff" : "Show raw JSON"}
                              </button>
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
                                No field-level diff payload was attached to this event.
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
                                          <code>{d.field}</code>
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
