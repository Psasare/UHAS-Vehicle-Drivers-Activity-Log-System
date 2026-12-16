import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { requireAuthUser } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/audit";
import { parseMediaKey } from "@/lib/storage";
import { isUuid, nonEmptyString, optionalNumber, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const SHIFT_LOG_TYPES = new Set([
  "standby_waiting",
  "handover",
  "cleaning_prep",
  "official_duty",
  "breakdown",
  "road_incident",
  "other_activity",
]);

export const SHIFT_LOG_SEVERITIES = new Set(["info", "warning", "urgent"]);

export async function GET(request: Request) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const { searchParams } = new URL(request.url);
  const shiftId = optionalString(searchParams.get("shift_id"));

  const params: unknown[] = [];
  const clauses: string[] = ["l.archived_at IS NULL"];

  if (user.role === "driver") {
    params.push(user.id);
    clauses.push(`l.driver_id = $${params.length}`);
  } else if (user.role === "department_head") {
    if (!user.department_id) return NextResponse.json({ logs: [] });
    params.push(user.department_id);
    clauses.push(`l.department_id_snapshot = $${params.length}`);
  }

  if (shiftId && isUuid(shiftId)) {
    params.push(shiftId);
    clauses.push(`l.shift_id = $${params.length}`);
  }

  const { rows } = await query(
    `SELECT
       l.id,
       l.shift_id,
       l.driver_id,
       u.full_name AS driver_name,
       l.vehicle_id,
       v.registration_number AS vehicle_registration,
       d.name AS department_name,
       l.log_type,
       l.severity,
       l.title,
       l.notes,
       l.location_name,
       l.latitude,
       l.longitude,
       l.photo_key,
       l.client_occurred_at::text,
       l.created_at::text
     FROM public.driver_shift_logs l
     JOIN public.users u ON u.id = l.driver_id
     LEFT JOIN public.vehicles v ON v.id = l.vehicle_id
     JOIN public.departments d ON d.id = l.department_id_snapshot
     WHERE ${clauses.join(" AND ")}
     ORDER BY l.client_occurred_at DESC
     LIMIT 80`,
    params
  );

  return NextResponse.json({ logs: rows });
}

export async function POST(request: Request) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const body = await request.json().catch(() => null);

  const logType = nonEmptyString(body?.log_type);
  const title = nonEmptyString(body?.title);
  const notes = nonEmptyString(body?.notes);
  const shiftId = optionalString(body?.shift_id);
  const vehicleId = optionalString(body?.vehicle_id);
  const locationName = optionalString(body?.location_name);
  const lat = optionalNumber(body?.latitude);
  const lng = optionalNumber(body?.longitude);
  const photoKey = optionalString(body?.photo_key);
  const requestedSeverity = nonEmptyString(body?.severity);

  if (!logType || !SHIFT_LOG_TYPES.has(logType) || !title || !notes) {
    return NextResponse.json(
      { error: "Valid log_type, title, and notes are required." },
      { status: 400 }
    );
  }
  if ((shiftId && !isUuid(shiftId)) || (vehicleId && !isUuid(vehicleId))) {
    return NextResponse.json({ error: "Invalid shift_id or vehicle_id." }, { status: 400 });
  }
  if (photoKey) {
    const parsed = parseMediaKey(photoKey);
    if (!parsed || parsed.ownerUserId !== user.id) {
      return NextResponse.json({ error: "Invalid photo_key." }, { status: 400 });
    }
  }

  const isIncident = logType === "breakdown" || logType === "road_incident";
  const severity =
    requestedSeverity && SHIFT_LOG_SEVERITIES.has(requestedSeverity)
      ? requestedSeverity
      : isIncident
        ? "urgent"
        : "info";

  const created = await withTransaction(async (client) => {
    let resolvedVehicleId = vehicleId ?? null;
    let resolvedShiftId = shiftId ?? null;
    let departmentId = user.department_id;

    if (resolvedShiftId) {
      const shiftRes = await client.query<{
        id: string;
        vehicle_id: string;
        department_id_snapshot: string;
      }>(
        `SELECT id, vehicle_id, department_id_snapshot
         FROM public.daily_shifts
         WHERE id = $1 AND driver_id = $2 AND archived_at IS NULL
         LIMIT 1`,
        [resolvedShiftId, user.id]
      );
      if (shiftRes.rows[0]) {
        resolvedVehicleId = resolvedVehicleId ?? shiftRes.rows[0].vehicle_id;
        departmentId = shiftRes.rows[0].department_id_snapshot;
      } else {
        resolvedShiftId = null;
      }
    }

    if (!departmentId && resolvedVehicleId) {
      const vehRes = await client.query<{ assigned_department_id: string | null }>(
        `SELECT assigned_department_id FROM public.vehicles WHERE id = $1 LIMIT 1`,
        [resolvedVehicleId]
      );
      departmentId = vehRes.rows[0]?.assigned_department_id ?? null;
    }

    if (!departmentId) {
      const fallback = await client.query<{ id: string }>(
        `SELECT id FROM public.departments WHERE archived_at IS NULL ORDER BY created_at ASC LIMIT 1`
      );
      departmentId = fallback.rows[0]?.id ?? null;
    }

    if (!departmentId) {
      return { error: "No active UHAS department is configured yet." as const };
    }

    let vehicleReg: string | null = null;
    if (resolvedVehicleId) {
      const vRegRes = await client.query<{ registration_number: string }>(
        `SELECT registration_number FROM public.vehicles WHERE id = $1 LIMIT 1`,
        [resolvedVehicleId]
      );
      vehicleReg = vRegRes.rows[0]?.registration_number ?? null;
    }

    const insertRes = await client.query(
      `INSERT INTO public.driver_shift_logs (
         shift_id, driver_id, vehicle_id, department_id_snapshot,
         log_type, severity, title, notes, location_name, latitude, longitude, photo_key
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        resolvedShiftId,
        user.id,
        resolvedVehicleId,
        departmentId,
        logType,
        severity,
        title.slice(0, 160),
        notes,
        locationName ? locationName.slice(0, 160) : null,
        lat,
        lng,
        photoKey ?? null,
      ]
    );
    const logRow = insertRes.rows[0];

    if (isIncident || severity === "urgent") {
      const prefix = logType === "breakdown" ? "Breakdown reported" : "Road incident reported";
      await client.query(
        `INSERT INTO public.alerts (
           target_role, department_id, alert_type, title, message, entity_type, entity_id
         )
         VALUES ('fleet_officer', $1, 'driver_incident', $2, $3, 'daily_shift', $4)`,
        [
          departmentId,
          `${prefix}${vehicleReg ? ` (${vehicleReg})` : ""}: ${title.slice(0, 90)}`,
          `${user.full_name}${locationName ? ` at ${locationName}` : ""}: ${notes.slice(0, 240)}`,
          resolvedShiftId ?? logRow.id,
        ]
      );
    }

    await recordAuditLog(
      {
        actorId: user.id,
        actorRole: user.role,
        action: "SHIFT_LOG_CREATE",
        entityType: "driver_shift_log",
        entityId: logRow.id,
        afterData: {
          log_type: logRow.log_type,
          severity: logRow.severity,
          title: logRow.title,
          vehicle_registration: vehicleReg,
          location_name: logRow.location_name,
        },
        request,
      },
      client
    );

    return { log: { ...logRow, vehicle_registration: vehicleReg, driver_name: user.full_name } };
  });

  if ("error" in created) {
    return NextResponse.json({ error: created.error }, { status: 400 });
  }

  return NextResponse.json({ log: created.log }, { status: 201 });
}
