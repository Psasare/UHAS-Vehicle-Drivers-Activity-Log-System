import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  requireRole,
} from "@/lib/auth/rbac";
import { isUuid, optionalDateString, optionalNumber, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const VEHICLE_TYPES = new Set(["pickup_truck", "suv", "saloon_car", "bus", "van", "other"]);
const FUEL_TYPES = new Set(["petrol", "diesel"]);
const ODOMETER_STATUSES = new Set(["working", "faulty"]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid vehicle id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const registrationNumber = optionalString(body?.registration_number)?.toUpperCase() ?? null;
  const chassisNumber = optionalString(body?.chassis_number)?.toUpperCase() ?? null;
  const vehicleType = optionalString(body?.vehicle_type);
  const make = optionalString(body?.make);
  const model = optionalString(body?.model);
  const modelYear = optionalNumber(body?.model_year);
  const fuelType = optionalString(body?.fuel_type);
  const tankCapacity = optionalNumber(body?.tank_capacity_litres);
  const hasKmMinKey = body && Object.prototype.hasOwnProperty.call(body, "expected_km_per_litre_min");
  const kmPerLMin = optionalNumber(body?.expected_km_per_litre_min);
  const hasKmMaxKey = body && Object.prototype.hasOwnProperty.call(body, "expected_km_per_litre_max");
  const kmPerLMax = optionalNumber(body?.expected_km_per_litre_max);
  const currentOdometer = optionalNumber(body?.current_odometer_km);
  const odometerStatus = optionalString(body?.odometer_status);
  const hasDriverKey = body && Object.prototype.hasOwnProperty.call(body, "assigned_driver_id");
  const assignedDriverId = hasDriverKey ? optionalString(body.assigned_driver_id) : undefined;
  const hasDeptKey = body && Object.prototype.hasOwnProperty.call(body, "assigned_department_id");
  const assignedDepartmentId = hasDeptKey ? optionalString(body.assigned_department_id) : undefined;
  const hasNextServiceKey = body && Object.prototype.hasOwnProperty.call(body, "next_service_due_date");
  const nextServiceDueDate = optionalDateString(body?.next_service_due_date);
  const hasNextServiceKmKey = body && Object.prototype.hasOwnProperty.call(body, "next_service_due_km");
  const nextServiceDueKm = optionalNumber(body?.next_service_due_km);
  const hasInsuranceKey = body && Object.prototype.hasOwnProperty.call(body, "insurance_expiry_date");
  const insuranceExpiryDate = optionalDateString(body?.insurance_expiry_date);
  const hasRoadworthinessKey = body && Object.prototype.hasOwnProperty.call(body, "roadworthiness_expiry_date");
  const roadworthinessExpiryDate = optionalDateString(body?.roadworthiness_expiry_date);

  if (
    (vehicleType && !VEHICLE_TYPES.has(vehicleType)) ||
    (fuelType && !FUEL_TYPES.has(fuelType)) ||
    (odometerStatus && !ODOMETER_STATUSES.has(odometerStatus)) ||
    (modelYear !== null && (modelYear < 1980 || modelYear > 2100)) ||
    (tankCapacity !== null && tankCapacity <= 0) ||
    (currentOdometer !== null && currentOdometer < 0) ||
    (assignedDriverId && !isUuid(assignedDriverId)) ||
    (assignedDepartmentId && !isUuid(assignedDepartmentId))
  ) {
    return NextResponse.json({ error: "Invalid vehicle update fields." }, { status: 400 });
  }

  try {
    const updated = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT * FROM public.vehicles WHERE id = $1 AND archived_at IS NULL`,
        [id]
      );
      if (!existing.rows[0]) return null;

      const { rows } = await client.query(
        `UPDATE public.vehicles
         SET registration_number = COALESCE($2, registration_number),
             chassis_number = COALESCE($3, chassis_number),
             vehicle_type = COALESCE($4, vehicle_type),
             make = COALESCE($5, make),
             model = COALESCE($6, model),
             model_year = COALESCE($7, model_year),
             fuel_type = COALESCE($8, fuel_type),
             tank_capacity_litres = COALESCE($9, tank_capacity_litres),
             expected_km_per_litre_min = CASE WHEN $22::boolean THEN $10 ELSE expected_km_per_litre_min END,
             expected_km_per_litre_max = CASE WHEN $23::boolean THEN $11 ELSE expected_km_per_litre_max END,
             current_odometer_km = COALESCE($12, current_odometer_km),
             odometer_status = COALESCE($13, odometer_status),
             assigned_driver_id = CASE WHEN $14::boolean THEN $15 ELSE assigned_driver_id END,
             assigned_department_id = CASE WHEN $16::boolean THEN $17 ELSE assigned_department_id END,
             next_service_due_date = CASE WHEN $24::boolean THEN $18 ELSE next_service_due_date END,
             next_service_due_km = CASE WHEN $25::boolean THEN $19 ELSE next_service_due_km END,
             insurance_expiry_date = CASE WHEN $26::boolean THEN $20 ELSE insurance_expiry_date END,
             roadworthiness_expiry_date = CASE WHEN $27::boolean THEN $21 ELSE roadworthiness_expiry_date END,
             updated_at = NOW()
         WHERE id = $1 AND archived_at IS NULL
         RETURNING *`,
        [
          id,
          registrationNumber,
          chassisNumber,
          vehicleType,
          make,
          model,
          modelYear !== null ? Math.trunc(modelYear) : null,
          fuelType,
          tankCapacity,
          kmPerLMin,
          kmPerLMax,
          currentOdometer,
          odometerStatus,
          Boolean(hasDriverKey),
          assignedDriverId ?? null,
          Boolean(hasDeptKey),
          assignedDepartmentId ?? null,
          nextServiceDueDate,
          nextServiceDueKm,
          insuranceExpiryDate,
          roadworthinessExpiryDate,
          Boolean(hasKmMinKey),
          Boolean(hasKmMaxKey),
          Boolean(hasNextServiceKey),
          Boolean(hasNextServiceKmKey),
          Boolean(hasInsuranceKey),
          Boolean(hasRoadworthinessKey),
        ]
      );

      await recordAuditLog(
        {
          actorId: authResult.user.id,
          actorRole: authResult.user.role,
          action: "UPDATE",
          entityType: "vehicle",
          entityId: id,
          beforeData: existing.rows[0],
          afterData: rows[0],
          request,
        },
        client
      );
      return rows[0];
    });

    if (!updated) {
      return NextResponse.json({ error: "Vehicle not found." }, { status: 404 });
    }
    return NextResponse.json({ vehicle: updated });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      return NextResponse.json({ error: "Registration or chassis number already exists." }, { status: 409 });
    }
    if (isPgForeignKeyViolation(err)) {
      return NextResponse.json({ error: "Assigned driver or department not found." }, { status: 400 });
    }
    throw err;
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid vehicle id." }, { status: 400 });
  }

  const result = await withTransaction(async (client) => {
    const openShift = await client.query(
      `SELECT id FROM public.daily_shifts WHERE vehicle_id = $1 AND status = 'open' AND archived_at IS NULL LIMIT 1`,
      [id]
    );
    if (openShift.rows[0]) {
      return { conflict: true as const };
    }

    const { rows } = await client.query(
      `UPDATE public.vehicles
       SET archived_at = NOW(), assigned_driver_id = NULL, updated_at = NOW()
       WHERE id = $1 AND archived_at IS NULL
       RETURNING id, registration_number, archived_at`,
      [id]
    );
    if (!rows[0]) return { notFound: true as const };

    await recordAuditLog(
      {
        actorId: authResult.user.id,
        actorRole: authResult.user.role,
        action: "ARCHIVE",
        entityType: "vehicle",
        entityId: id,
        beforeData: { archived_at: null },
        afterData: rows[0],
        request,
      },
      client
    );
    return { archived: rows[0] };
  });

  if ("conflict" in result) {
    return NextResponse.json(
      { error: "Cannot archive vehicle while a driver has an open shift on it." },
      { status: 409 }
    );
  }
  if ("notFound" in result) {
    return NextResponse.json({ error: "Vehicle not found." }, { status: 404 });
  }
  return NextResponse.json({ vehicle: result.archived });
}
