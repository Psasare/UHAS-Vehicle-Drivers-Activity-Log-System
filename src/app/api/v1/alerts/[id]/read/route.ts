import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { requireAuthUser } from "@/lib/auth/rbac";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid alert id." }, { status: 400 });
  }

  const { user } = authResult;
  const params: unknown[] = [id];
  let scopeSql = "";
  if (user.role === "driver") {
    params.push(user.id);
    scopeSql = `AND target_user_id = $${params.length}`;
  } else if (user.role === "department_head") {
    params.push(user.department_id ?? "00000000-0000-0000-0000-000000000000");
    scopeSql = `AND department_id = $${params.length}`;
  }

  const updated = await withTransaction(async (client) => {
    const existing = await client.query<{
      id: string;
      alert_type: string;
      title: string;
      is_read: boolean;
    }>(
      `SELECT id, alert_type, title, is_read
       FROM public.alerts
       WHERE id = $1 ${scopeSql}
       LIMIT 1`,
      params
    );
    if (!existing.rows[0]) return null;

    const { rows } = await client.query(
      `UPDATE public.alerts SET is_read = TRUE WHERE id = $1 ${scopeSql} RETURNING id, is_read`,
      params
    );

    if (!existing.rows[0].is_read) {
      await recordAuditLog(
        {
          actorId: user.id,
          actorRole: user.role,
          action: "ALERT_READ",
          entityType: "alert",
          entityId: id,
          beforeData: {
            alert_type: existing.rows[0].alert_type,
            title: existing.rows[0].title,
            is_read: false,
          },
          afterData: {
            alert_type: existing.rows[0].alert_type,
            title: existing.rows[0].title,
            is_read: true,
          },
          request,
        },
        client
      );
    }

    return rows[0];
  });

  if (!updated) {
    return NextResponse.json({ error: "Alert not found." }, { status: 404 });
  }
  return NextResponse.json({ alert: updated });
}
