import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { ADMIN_MANAGER_ROLES, requireRole } from "@/lib/auth/rbac";
import { isUuid, nonEmptyString, optionalNumber } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid shift ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const closingOdometerKm = optionalNumber(body?.closing_odometer_km);
  const reason = nonEmptyString(body?.reason);

  if (closingOdometerKm === null || closingOdometerKm < 0) {
    return NextResponse.json({ error: "Valid closing_odometer_km is required." }, { status: 400 });
  }
  if (!reason || reason.length < 3) {
    return NextResponse.json(
      { error: "Provide an admin note explaining why this shift is being force-closed." },
      { status: 400 }
    );
  }

  const result = await withTransaction(async (client) => {
    const shiftRes = await client.query<{
      id: string;
      driver_id: string;
      vehicle_id: string;
      status: string;
      opening_odometer_km: string;
      closing_odometer_km: string | null;
      condition_notes: string | null;
    }>(
      `SELECT id, driver_id, vehicle_id, status, opening_odometer_km::text, closing_odometer_km::text, condition_notes
       FROM public.daily_shifts
       WHERE id = $1 AND archived_at IS NULL
       FOR UPDATE`,
      [id]
    );

    const shift = shiftRes.rows[0];
    if (!shift) return { error: "Shift not found.", status: 404 as const };
    if (shift.status === "closed") {
      return { error: "Shift is already closed.", status: 409 as const };
    }

    const openingKm = Number(shift.opening_odometer_km);
    if (closingOdometerKm < openingKm) {
      return {
        error: `Closing odometer (${closingOdometerKm} km) cannot be less than opening odometer (${openingKm} km).`,
        status: 400 as const,
      };
    }

    const cancelledTripsRes = await client.query<{ id: string }>(
      `UPDATE public.trips
       SET status = 'cancelled',
           client_ended_at = COALESCE(client_ended_at, NOW()),
           notes = CASE
             WHEN notes IS NULL OR BTRIM(notes) = '' THEN $2
             ELSE notes || ' | ' || $2
           END,
           updated_at = NOW()
       WHERE shift_id = $1 AND status = 'in_progress' AND archived_at IS NULL
       RETURNING id`,
      [id, `Force-closed by admin: ${reason}`]
    );

    const adminNoteLine = `Force-closed by ${authResult.user.full_name}: ${reason}`;
    const mergedNotes = shift.condition_notes
      ? `${shift.condition_notes} | ${adminNoteLine}`
      : adminNoteLine;

    const updatedRes = await client.query(
      `UPDATE public.daily_shifts
       SET status = 'closed',
           closing_odometer_km = $2,
           client_checked_out_at = COALESCE(client_checked_out_at, NOW()),
           condition_notes = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, closingOdometerKm, mergedNotes]
    );

    await client.query(
      `UPDATE public.vehicles
       SET current_odometer_km = GREATEST(current_odometer_km, $2),
           updated_at = NOW()
       WHERE id = $1 AND archived_at IS NULL`,
      [shift.vehicle_id, closingOdometerKm]
    );

    const updated = updatedRes.rows[0];
    await recordAuditLog(
      {
        actorId: authResult.user.id,
        actorRole: authResult.user.role,
        action: "SHIFT_FORCE_CLOSE",
        entityType: "daily_shift",
        entityId: id,
        beforeData: {
          status: shift.status,
          opening_odometer_km: shift.opening_odometer_km,
          closing_odometer_km: shift.closing_odometer_km,
        },
        afterData: {
          status: updated.status,
          closing_odometer_km: updated.closing_odometer_km,
          admin_reason: reason,
          cancelled_trip_ids: cancelledTripsRes.rows.map((r) => r.id),
        },
        request,
      },
      client
    );

    return {
      shift: updated,
      cancelledTripsCount: cancelledTripsRes.rows.length,
    };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    shift: result.shift,
    cancelled_trips_count: result.cancelledTripsCount,
  });
}
