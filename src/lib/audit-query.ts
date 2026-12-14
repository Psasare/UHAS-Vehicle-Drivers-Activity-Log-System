import { query } from "@/lib/db";

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  occurred_at: string;
}

export interface AuditQueryFilters {
  q?: string | null;
  action?: string | null;
  entityType?: string | null;
  role?: string | null;
  from?: string | null;
  to?: string | null;
  page?: number;
  limit?: number;
}

export interface AuditSummaryMetrics {
  total_events: number;
  last_24h: number;
  security_events: number;
  reviews_count: number;
}

export interface AuditQueryResult {
  audit_logs: AuditLogRecord[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  summary: AuditSummaryMetrics;
  facets: {
    actions: string[];
    entity_types: string[];
  };
}

function isValidDateStr(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export async function queryAuditLogs(filters: AuditQueryFilters = {}): Promise<AuditQueryResult> {
  const limit = Math.min(Math.max(Math.trunc(filters.limit ?? 50), 1), 200);
  const page = Math.max(Math.trunc(filters.page ?? 1), 1);
  const offset = (page - 1) * limit;

  const params: unknown[] = [];
  const clauses: string[] = [];

  const q = filters.q?.trim();
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    clauses.push(
      `(COALESCE(u.full_name, '') ILIKE $${idx}
        OR COALESCE(u.email, '') ILIKE $${idx}
        OR a.action ILIKE $${idx}
        OR a.entity_type ILIKE $${idx}
        OR COALESCE(a.entity_id::text, '') ILIKE $${idx}
        OR COALESCE(a.ip_address::text, '') ILIKE $${idx}
        OR COALESCE(a.after_data::text, '') ILIKE $${idx}
        OR COALESCE(a.before_data::text, '') ILIKE $${idx})`
    );
  }

  if (filters.action?.trim()) {
    params.push(filters.action.trim());
    clauses.push(`a.action = $${params.length}`);
  }

  if (filters.entityType?.trim()) {
    params.push(filters.entityType.trim());
    clauses.push(`a.entity_type = $${params.length}`);
  }

  if (filters.role?.trim()) {
    params.push(filters.role.trim());
    clauses.push(`a.actor_role = $${params.length}`);
  }

  if (isValidDateStr(filters.from)) {
    params.push(filters.from);
    clauses.push(`a.occurred_at >= ($${params.length}::date)`);
  }

  if (isValidDateStr(filters.to)) {
    params.push(filters.to);
    clauses.push(`a.occurred_at < ($${params.length}::date + INTERVAL '1 day')`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const [countRes, rowsRes, summaryRes, actionsRes, entitiesRes] = await Promise.all([
    query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM public.audit_logs a
       LEFT JOIN public.users u ON u.id = a.actor_id
       ${whereSql}`,
      params
    ),
    query<AuditLogRecord>(
      `SELECT
         a.id::text,
         a.actor_id::text,
         u.full_name AS actor_name,
         u.email AS actor_email,
         a.actor_role,
         a.action,
         a.entity_type,
         a.entity_id::text,
         a.before_data,
         a.after_data,
         a.ip_address::text AS ip_address,
         a.user_agent,
         a.occurred_at::text
       FROM public.audit_logs a
       LEFT JOIN public.users u ON u.id = a.actor_id
       ${whereSql}
       ORDER BY a.occurred_at DESC, a.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query<AuditSummaryMetrics>(
      `SELECT
         COUNT(*)::int AS total_events,
         COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '24 hours')::int AS last_24h,
         COUNT(*) FILTER (WHERE action IN ('USER_PROVISION', 'LOCK_USER', 'PROFILE_UPDATE', 'ARCHIVE'))::int AS security_events,
         COUNT(*) FILTER (WHERE action IN ('APPROVE', 'REJECT', 'NEEDS_CORRECTION', 'RESOLVE', 'FUEL_REVIEW', 'MAINTENANCE_REVIEW'))::int AS reviews_count
       FROM public.audit_logs`
    ),
    query<{ action: string }>(`SELECT DISTINCT action FROM public.audit_logs ORDER BY action ASC`),
    query<{ entity_type: string }>(`SELECT DISTINCT entity_type FROM public.audit_logs ORDER BY entity_type ASC`),
  ]);

  const total = countRes.rows[0]?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    audit_logs: rowsRes.rows,
    total,
    page,
    limit,
    total_pages: totalPages,
    summary: summaryRes.rows[0] ?? {
      total_events: 0,
      last_24h: 0,
      security_events: 0,
      reviews_count: 0,
    },
    facets: {
      actions: actionsRes.rows.map((r) => r.action),
      entity_types: entitiesRes.rows.map((r) => r.entity_type),
    },
  };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildAuditLogsCsv(rows: AuditLogRecord[]): string {
  const header = [
    "Event ID",
    "Timestamp (UTC)",
    "Actor Name",
    "Actor Email",
    "Actor Role",
    "Action",
    "Entity Type",
    "Entity ID",
    "IP Address",
    "Before Data",
    "After Data",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.occurred_at,
        r.actor_name || "System",
        r.actor_email || "",
        r.actor_role || "",
        r.action,
        r.entity_type,
        r.entity_id || "",
        r.ip_address || "",
        r.before_data ? JSON.stringify(r.before_data) : "",
        r.after_data ? JSON.stringify(r.after_data) : "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }
  return lines.join("\r\n");
}
