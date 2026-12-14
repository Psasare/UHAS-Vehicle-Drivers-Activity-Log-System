import type { PoolClient } from "pg";
import { query } from "@/lib/db";

export interface AuditLogInput {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  request?: Request;
}

function normalizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  // Handle RFC 7239 Forwarded header entries like for="[2001:db8::1]:4711" or for=192.0.2.43:1234
  if (value.startsWith('"') && value.endsWith('"')) {
    value = value.slice(1, -1).trim();
  }
  if (value.startsWith("[")) {
    const closeIdx = value.indexOf("]");
    if (closeIdx > 1) {
      value = value.slice(1, closeIdx);
    }
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(value)) {
    value = value.split(":")[0];
  }

  return /^[0-9a-fA-F:.]{3,45}$/.test(value) ? value : null;
}

function extractClientIp(request?: Request): string | null {
  if (!request) return null;

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    for (const part of forwardedFor.split(",")) {
      const parsed = normalizeIpCandidate(part);
      if (parsed) return parsed;
    }
  }

  const singleHeaders = [
    request.headers.get("cf-connecting-ip"),
    request.headers.get("x-vercel-forwarded-for"),
    request.headers.get("x-real-ip"),
  ];
  for (const headerVal of singleHeaders) {
    const parsed = normalizeIpCandidate(headerVal);
    if (parsed) return parsed;
  }

  const forwarded = request.headers.get("forwarded");
  if (forwarded) {
    const match = /for=([^;,\s]+)/i.exec(forwarded);
    const parsed = normalizeIpCandidate(match?.[1]);
    if (parsed) return parsed;
  }

  return null;
}

/**
 * Appends an immutable event to public.audit_logs.
 * Pass `client` when recording inside an active database transaction.
 */
export async function recordAuditLog(input: AuditLogInput, client?: PoolClient): Promise<void> {
  const sql = `
    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id,
      before_data, after_data, ip_address, user_agent
    )
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::inet, $9)
  `;

  const params = [
    input.actorId ?? null,
    input.actorRole ?? null,
    input.action,
    input.entityType,
    input.entityId ?? null,
    input.beforeData !== undefined ? JSON.stringify(input.beforeData) : null,
    input.afterData !== undefined ? JSON.stringify(input.afterData) : null,
    extractClientIp(input.request),
    input.request?.headers.get("user-agent")?.slice(0, 500) ?? null,
  ];

  if (client) {
    await client.query(sql, params);
  } else {
    await query(sql, params);
  }
}
