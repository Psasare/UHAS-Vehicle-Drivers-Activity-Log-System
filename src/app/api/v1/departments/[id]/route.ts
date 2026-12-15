import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { ADMIN_MANAGER_ROLES, isPgUniqueViolation, requireRole } from "@/lib/auth/rbac";
import { isUuid, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ORG_TYPES = new Set(["unit", "department", "directorate", "institute"]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid department id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const name = optionalString(body?.name);
  const orgType = optionalString(body?.org_type);
  const code = body?.code === null ? null : optionalString(body?.code)?.toUpperCase();

  if (orgType && !ORG_TYPES.has(orgType)) {
    return NextResponse.json({ error: "Invalid org_type." }, { status: 400 });
  }

  try {
    const updated = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id, name, org_type, code FROM public.departments WHERE id = $1 AND archived_at IS NULL`,
        [id]
      );
      if (!existing.rows[0]) return null;

      const before = existing.rows[0];
      const { rows } = await client.query(
        `UPDATE public.departments
         SET name = COALESCE($2, name),
             org_type = COALESCE($3, org_type),
             code = CASE WHEN $4::boolean THEN $5 ELSE code END,
             updated_at = NOW()
         WHERE id = $1 AND archived_at IS NULL
         RETURNING id, name, org_type, code, created_at, updated_at`,
        [id, name, orgType, body?.code !== undefined, code ?? null]
      );

      await recordAuditLog(
        {
          actorId: authResult.user.id,
          actorRole: authResult.user.role,
          action: "UPDATE",
          entityType: "department",
          entityId: id,
          beforeData: before,
          afterData: rows[0],
          request,
        },
        client
      );
      return rows[0];
    });

    if (!updated) {
      return NextResponse.json({ error: "Department not found." }, { status: 404 });
    }
    return NextResponse.json({ department: updated });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      return NextResponse.json({ error: "Department code already exists." }, { status: 409 });
    }
    throw err;
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid department id." }, { status: 400 });
  }

  const result = await withTransaction(async (client) => {
    const usageRes = await client.query<{ users_count: string; vehicles_count: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM public.users WHERE department_id = $1 AND archived_at IS NULL) AS users_count,
         (SELECT COUNT(*)::text FROM public.vehicles WHERE assigned_department_id = $1 AND archived_at IS NULL) AS vehicles_count`,
      [id]
    );
    const assignedUsers = Number(usageRes.rows[0]?.users_count ?? 0);
    const assignedVehicles = Number(usageRes.rows[0]?.vehicles_count ?? 0);
    if (assignedUsers > 0 || assignedVehicles > 0) {
      return { conflict: { assignedUsers, assignedVehicles } };
    }

    const { rows } = await client.query(
      `UPDATE public.departments
       SET archived_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND archived_at IS NULL
       RETURNING id, name, org_type, code, archived_at`,
      [id]
    );
    if (!rows[0]) return { notFound: true as const };

    await recordAuditLog(
      {
        actorId: authResult.user.id,
        actorRole: authResult.user.role,
        action: "ARCHIVE",
        entityType: "department",
        entityId: id,
        beforeData: { archived_at: null },
        afterData: rows[0],
        request,
      },
      client
    );
    return { archived: rows[0] };
  });

  if ("conflict" in result && result.conflict) {
    const parts: string[] = [];
    if (result.conflict.assignedUsers > 0) {
      parts.push(`${result.conflict.assignedUsers} active user${result.conflict.assignedUsers === 1 ? "" : "s"}`);
    }
    if (result.conflict.assignedVehicles > 0) {
      parts.push(`${result.conflict.assignedVehicles} vehicle${result.conflict.assignedVehicles === 1 ? "" : "s"}`);
    }
    return NextResponse.json(
      { error: `Cannot archive this unit while ${parts.join(" and ")} are assigned to it. Reassign them first.` },
      { status: 409 }
    );
  }
  if ("notFound" in result) {
    return NextResponse.json({ error: "Department not found." }, { status: 404 });
  }
  return NextResponse.json({ department: result.archived });
}
