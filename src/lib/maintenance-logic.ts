import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { withTransaction, type FleetUserRow } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { DomainError } from "@/lib/driver-logic";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";

export const WORK_TYPES = new Set([
  "routine_service",
  "repair",
  "tyres",
  "battery",
  "car_wash",
  "tolls_parking",
  "lubricants_fluids",
  "spare_parts",
  "daily_expense",
  "driver_issue_report",
  "other",
]);

async function resolveDepartmentId(
  client: PoolClient,
  vehicleDepartmentId: string | null,
  userDepartmentId: string | null
): Promise<string> {
  if (vehicleDepartmentId) return vehicleDepartmentId;
  if (userDepartmentId) return userDepartmentId;
  const fallback = await client.query<{ id: string }>(
    `SELECT id FROM public.departments WHERE archived_at IS NULL ORDER BY created_at ASC LIMIT 1`
  );
  if (!fallback.rows[0]) {
    throw new DomainError(
      "No active UHAS department exists yet. Ask an IT Admin to add departments in Fleet Administration.",
      400
    );
  }
  return fallback.rows[0].id;
}

async function applyVehicleServiceUpdate(
  client: PoolClient,
  params: {
    vehicleId: string;
    odometerKm: number | null;
    nextServiceDueDate: string | null;
    nextServiceDueKm: number | null;
    odometerStatus: string;
  }
) {
  await client.query(
    `UPDATE public.vehicles
     SET next_service_due_date = COALESCE($2::date, next_service_due_date),
         next_service_due_km = COALESCE($3::numeric, next_service_due_km),
         current_odometer_km = CASE
           WHEN $4 = 'working' AND $5::numeric IS NOT NULL THEN GREATEST(current_odometer_km, $5::numeric)
           ELSE current_odometer_km
         END,
         updated_at = NOW()
     WHERE id = $1`,
    [
      params.vehicleId,
      params.nextServiceDueDate,
      params.nextServiceDueKm,
      params.odometerStatus,
      params.odometerKm,
    ]
  );
}

export async function createMaintenanceEntry(params: {
  user: FleetUserRow;
  vehicleId: string;
  workType: string;
  description: string;
  partsReplaced?: string | null;
  workshopName?: string | null;
  cost: number;
  odometerKm?: number | null;
  receiptPhotoKey?: string | null;
  nextServiceDueDateSet?: string | null;
  nextServiceDueKmSet?: number | null;
  autoApprove?: boolean;
  idempotencyKey?: string | null;
  clientOccurredAt?: string | null;
  request?: Request;
}) {
  if (!WORK_TYPES.has(params.workType)) {
    throw new DomainError("Invalid work_type.", 400);
  }
  const isManager = ADMIN_MANAGER_ROLES.includes(params.user.role);

  const idempotencyKey = params.idempotencyKey || crypto.randomUUID();
  const occurredAt = params.clientOccurredAt ? new Date(params.clientOccurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw new DomainError("Invalid client_occurred_at timestamp.", 400);
  }

  const shouldApprove = isManager && params.autoApprove === true;
  const approvalStatus = shouldApprove ? "approved" : "submitted";

  return withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT * FROM public.maintenance_entries WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (existing.rows[0]) {
      return { entry: existing.rows[0], duplicateIgnored: true };
    }

    const vehRes = await client.query<{
      id: string;
      registration_number: string;
      assigned_department_id: string | null;
      odometer_status: string;
    }>(
      `SELECT id, registration_number, assigned_department_id, odometer_status
       FROM public.vehicles
       WHERE id = $1 AND archived_at IS NULL
       LIMIT 1`,
      [params.vehicleId]
    );
    const vehicle = vehRes.rows[0];
    if (!vehicle) throw new DomainError("Vehicle not found.", 404);

    const departmentId = await resolveDepartmentId(client, vehicle.assigned_department_id, params.user.department_id);

    const insertRes = await client.query(
      `INSERT INTO public.maintenance_entries (
         idempotency_key, vehicle_id, reported_by_driver_id, department_id_snapshot,
         work_type, description, parts_replaced, workshop_name, cost, odometer_km,
         receipt_photo_key, next_service_due_date_set, next_service_due_km_set, approval_status,
         reviewed_by, reviewed_at, client_occurred_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       RETURNING *`,
      [
        idempotencyKey,
        vehicle.id,
        params.user.role === "driver" ? params.user.id : null,
        departmentId,
        params.workType,
        params.description,
        params.partsReplaced ?? null,
        params.workshopName ?? null,
        params.cost,
        params.odometerKm ?? null,
        params.receiptPhotoKey ?? null,
        isManager ? params.nextServiceDueDateSet ?? null : null,
        isManager ? params.nextServiceDueKmSet ?? null : null,
        approvalStatus,
        shouldApprove ? params.user.id : null,
        shouldApprove ? new Date().toISOString() : null,
        occurredAt.toISOString(),
      ]
    );
    const entry = insertRes.rows[0];

    if (shouldApprove) {
      await applyVehicleServiceUpdate(client, {
        vehicleId: vehicle.id,
        odometerKm: params.odometerKm ?? null,
        nextServiceDueDate: params.nextServiceDueDateSet ?? null,
        nextServiceDueKm: params.nextServiceDueKmSet ?? null,
        odometerStatus: vehicle.odometer_status,
      });
    }

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "MAINTENANCE_CREATE",
        entityType: "maintenance_entry",
        entityId: entry.id,
        afterData: {
          vehicle_id: vehicle.id,
          work_type: params.workType,
          cost: entry.cost,
          approval_status: approvalStatus,
        },
        request: params.request,
      },
      client
    );

    return { entry, duplicateIgnored: false };
  });
}

export async function reviewMaintenanceEntry(params: {
  reviewer: FleetUserRow;
  entryId: string;
  decision: "approved" | "needs_correction" | "rejected";
  reviewNote?: string | null;
  cost?: number | null;
  workshopName?: string | null;
  partsReplaced?: string | null;
  nextServiceDueDateSet?: string | null;
  nextServiceDueKmSet?: number | null;
  request?: Request;
}) {
  if ((params.decision === "needs_correction" || params.decision === "rejected") && !params.reviewNote?.trim()) {
    throw new DomainError("A review_note is required when requesting correction or rejecting.", 400);
  }

  return withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT m.*, v.odometer_status
       FROM public.maintenance_entries m
       JOIN public.vehicles v ON v.id = m.vehicle_id
       WHERE m.id = $1 AND m.archived_at IS NULL
       LIMIT 1`,
      [params.entryId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new DomainError("Maintenance entry not found.", 404);
    if (existing.approval_status === "approved" || existing.approval_status === "rejected") {
      throw new DomainError(`Maintenance entry is already finalized as '${existing.approval_status}'.`, 409);
    }

    const updatedRes = await client.query(
      `UPDATE public.maintenance_entries
       SET approval_status = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           review_note = $4,
           cost = COALESCE($5, cost),
           workshop_name = COALESCE($6, workshop_name),
           parts_replaced = COALESCE($7, parts_replaced),
           next_service_due_date_set = COALESCE($8::date, next_service_due_date_set),
           next_service_due_km_set = COALESCE($9::numeric, next_service_due_km_set),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        existing.id,
        params.decision,
        params.reviewer.id,
        params.reviewNote?.trim() ?? null,
        params.cost ?? null,
        params.workshopName ?? null,
        params.partsReplaced ?? null,
        params.nextServiceDueDateSet ?? null,
        params.nextServiceDueKmSet ?? null,
      ]
    );
    const updated = updatedRes.rows[0];

    if (params.decision === "approved") {
      await applyVehicleServiceUpdate(client, {
        vehicleId: existing.vehicle_id,
        odometerKm: updated.odometer_km !== null ? Number(updated.odometer_km) : null,
        nextServiceDueDate: updated.next_service_due_date_set
          ? new Date(updated.next_service_due_date_set).toISOString().slice(0, 10)
          : null,
        nextServiceDueKm: updated.next_service_due_km_set !== null ? Number(updated.next_service_due_km_set) : null,
        odometerStatus: existing.odometer_status,
      });
    }

    await recordAuditLog(
      {
        actorId: params.reviewer.id,
        actorRole: params.reviewer.role,
        action: `MAINTENANCE_${params.decision.toUpperCase()}`,
        entityType: "maintenance_entry",
        entityId: existing.id,
        beforeData: {
          approval_status: existing.approval_status,
          review_note: existing.review_note ?? null,
          cost: existing.cost,
          workshop_name: existing.workshop_name ?? null,
          parts_replaced: existing.parts_replaced ?? null,
          next_service_due_date_set: existing.next_service_due_date_set ?? null,
          next_service_due_km_set: existing.next_service_due_km_set ?? null,
        },
        afterData: {
          approval_status: params.decision,
          review_note: updated.review_note ?? null,
          cost: updated.cost,
          workshop_name: updated.workshop_name ?? null,
          parts_replaced: updated.parts_replaced ?? null,
          next_service_due_date_set: updated.next_service_due_date_set ?? null,
          next_service_due_km_set: updated.next_service_due_km_set ?? null,
        },
        request: params.request,
      },
      client
    );

    return updated;
  });
}
