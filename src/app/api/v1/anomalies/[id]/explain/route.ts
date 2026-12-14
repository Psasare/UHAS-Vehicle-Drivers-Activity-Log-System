import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { requireAuthUser } from "@/lib/auth/rbac";
import { isUuid, nonEmptyString } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid anomaly id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const explanation = nonEmptyString(body?.driver_explanation);
  if (!explanation) {
    return NextResponse.json({ error: "driver_explanation is required." }, { status: 400 });
  }

  const result = await withTransaction(async (client) => {
    const existing = await client.query<{
      id: string;
      driver_id: string | null;
      driver_explanation: string | null;
      flag_type: string;
    }>(
      `SELECT id, driver_id, driver_explanation, flag_type FROM public.anomaly_flags WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!existing.rows[0]) return { notFound: true as const };
    if (existing.rows[0].driver_id !== authResult.user.id) {
      return { forbidden: true as const };
    }

    const updated = await client.query(
      `UPDATE public.anomaly_flags
       SET driver_explanation = $2
       WHERE id = $1
       RETURNING *`,
      [id, explanation]
    );

    await recordAuditLog(
      {
        actorId: authResult.user.id,
        actorRole: authResult.user.role,
        action: "ANOMALY_EXPLAIN",
        entityType: "anomaly_flag",
        entityId: id,
        beforeData: {
          flag_type: existing.rows[0].flag_type,
          driver_explanation: existing.rows[0].driver_explanation,
        },
        afterData: {
          flag_type: existing.rows[0].flag_type,
          driver_explanation: explanation,
        },
        request,
      },
      client
    );
    return { anomaly: updated.rows[0] };
  });

  if ("notFound" in result) return NextResponse.json({ error: "Anomaly not found." }, { status: 404 });
  if ("forbidden" in result) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  return NextResponse.json({ anomaly: result.anomaly });
}
