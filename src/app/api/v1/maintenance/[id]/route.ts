import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { requireAuthUser } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/audit";
import { WORK_TYPES } from "@/lib/maintenance-logic";
import { parseMediaKey } from "@/lib/storage";
import { isUuid, nonEmptyString, optionalNumber, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid expense ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const workType = optionalString(body?.work_type);
  const description = optionalString(body?.description);
  const workshopName = body && Object.prototype.hasOwnProperty.call(body, "workshop_name")
    ? optionalString(body.workshop_name)
    : undefined;
  const partsReplaced = body && Object.prototype.hasOwnProperty.call(body, "parts_replaced")
    ? optionalString(body.parts_replaced)
    : undefined;
  const cost = optionalNumber(body?.cost);
  const odometerKm = body && Object.prototype.hasOwnProperty.call(body, "odometer_km")
    ? optionalNumber(body.odometer_km)
    : undefined;
  const receiptPhotoKey = body && Object.prototype.hasOwnProperty.call(body, "receipt_photo_key")
    ? optionalString(body.receipt_photo_key)
    : undefined;

  if (
    (workType && !WORK_TYPES.has(workType)) ||
    (cost !== null && cost < 0) ||
    (odometerKm !== undefined && odometerKm !== null && odometerKm < 0) ||
    (receiptPhotoKey && !parseMediaKey(receiptPhotoKey))
  ) {
    return NextResponse.json({ error: "Invalid expense correction fields." }, { status: 400 });
  }

  const result = await withTransaction(async (client) => {
    const existingRes = await client.query<{
      id: string;
      reported_by_driver_id: string | null;
      approval_status: string;
      work_type: string;
      description: string;
      workshop_name: string | null;
      parts_replaced: string | null;
      cost: string;
      odometer_km: string | null;
      receipt_photo_key: string | null;
    }>(
      `SELECT id, reported_by_driver_id, approval_status, work_type, description,
              workshop_name, parts_replaced, cost::text, odometer_km::text, receipt_photo_key
       FROM public.maintenance_entries
       WHERE id = $1 AND archived_at IS NULL
       FOR UPDATE`,
      [id]
    );

    const before = existingRes.rows[0];
    if (!before) return { error: "Expense entry not found.", status: 404 as const };

    if (user.role === "driver" && before.reported_by_driver_id !== user.id) {
      return { error: "Forbidden: you can only edit your own expense entries.", status: 403 as const };
    }

    if (before.approval_status !== "needs_correction") {
      return {
        error: "Only entries marked 'needs correction' can be edited and resubmitted.",
        status: 409 as const,
      };
    }

    const nextWorkType = workType ?? before.work_type;
    const nextDescription = nonEmptyString(description) ?? before.description;
    const nextCost = nextWorkType === "driver_issue_report" ? 0 : (cost ?? Number(before.cost));
    const nextWorkshop = workshopName !== undefined ? workshopName : before.workshop_name;
    const nextParts = partsReplaced !== undefined ? partsReplaced : before.parts_replaced;
    const nextOdo = odometerKm !== undefined ? odometerKm : (before.odometer_km ? Number(before.odometer_km) : null);
    const nextPhoto = receiptPhotoKey !== undefined ? receiptPhotoKey : before.receipt_photo_key;

    const updatedRes = await client.query(
      `UPDATE public.maintenance_entries
       SET work_type = $2,
           description = $3,
           workshop_name = $4,
           parts_replaced = $5,
           cost = $6,
           odometer_km = $7,
           receipt_photo_key = $8,
           approval_status = 'submitted',
           review_note = NULL,
           reviewed_by = NULL,
           reviewed_at = NULL,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, nextWorkType, nextDescription, nextWorkshop, nextParts, nextCost, nextOdo, nextPhoto]
    );

    const updated = updatedRes.rows[0];
    await recordAuditLog(
      {
        actorId: user.id,
        actorRole: user.role,
        action: "MAINTENANCE_RESUBMIT",
        entityType: "maintenance_entry",
        entityId: id,
        beforeData: before,
        afterData: updated,
        request,
      },
      client
    );

    return { entry: updated };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ maintenance_entry: result.entry });
}
