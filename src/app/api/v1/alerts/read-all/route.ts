import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAuthUser } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const params: unknown[] = [];
  const clauses: string[] = ["is_read = FALSE"];

  if (user.role === "driver") {
    params.push(user.id);
    clauses.push(`target_user_id = $${params.length}`);
  } else if (user.role === "department_head") {
    if (!user.department_id) {
      return NextResponse.json({ updated_count: 0 });
    }
    params.push(user.department_id, user.id);
    clauses.push(`(department_id = $1 OR target_user_id = $2)`);
  }

  const { rows } = await query<{ id: string }>(
    `UPDATE public.alerts
     SET is_read = TRUE
     WHERE ${clauses.join(" AND ")}
     RETURNING id`,
    params
  );

  if (rows.length > 0) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: "ALERT_READ_ALL",
      entityType: "alert",
      afterData: { updated_count: rows.length },
      request,
    });
  }

  return NextResponse.json({ updated_count: rows.length });
}
