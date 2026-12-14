import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { withTransaction, type FleetUserRow } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { DomainError } from "@/lib/driver-logic";

export type FuelUnit = "litres" | "imperial_gallons" | "us_gallons";
export type ApprovalStatus = "submitted" | "approved" | "needs_correction" | "rejected";

const UNIT_FACTORS: Record<FuelUnit, number> = {
  litres: 1,
  imperial_gallons: 4.54609,
  us_gallons: 3.78541,
};

export function isValidFuelUnit(value: unknown): value is FuelUnit {
  return value === "litres" || value === "imperial_gallons" || value === "us_gallons";
}

export function normalizeLitres(quantity: number, unit: FuelUnit): number {
  return Number((quantity * UNIT_FACTORS[unit]).toFixed(3));
}

async function resolveDepartmentId(
  client: PoolClient,
  vehicleDepartmentId: string | null,
  driverDepartmentId: string | null
): Promise<string> {
  if (vehicleDepartmentId) return vehicleDepartmentId;
  if (driverDepartmentId) return driverDepartmentId;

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

/**
 * Computes km/L strictly between two full-tank entries ordered by client_occurred_at,
 * summing all intermediate partial fills + the closing full fill.
 */
async function computeFullTankEfficiency(
  client: PoolClient,
  params: {
    vehicleId: string;
    currentOdometerKm: number;
    currentLitres: number;
    occurredAtIso: string;
    excludeFuelId?: string;
  }
): Promise<number | null> {
  const prevFullRes = await client.query<{
    id: string;
    odometer_km: string;
    client_occurred_at: string;
  }>(
    `SELECT id, odometer_km::text, client_occurred_at::text
     FROM public.fuel_entries
     WHERE vehicle_id = $1
       AND is_full_tank = TRUE
       AND approval_status IN ('submitted', 'approved')
       AND archived_at IS NULL
       AND client_occurred_at < $2
       AND ($3::uuid IS NULL OR id <> $3::uuid)
     ORDER BY client_occurred_at DESC
     LIMIT 1`,
    [params.vehicleId, params.occurredAtIso, params.excludeFuelId ?? null]
  );

  const prevFull = prevFullRes.rows[0];
  if (!prevFull) return null;

  const distanceKm = params.currentOdometerKm - Number(prevFull.odometer_km);
  if (distanceKm <= 0) return null;

  const partialsRes = await client.query<{ sum_litres: string }>(
    `SELECT COALESCE(SUM(litres_normalized), 0)::text AS sum_litres
     FROM public.fuel_entries
     WHERE vehicle_id = $1
       AND is_full_tank = FALSE
       AND approval_status IN ('submitted', 'approved')
       AND archived_at IS NULL
       AND client_occurred_at > $2
       AND client_occurred_at < $3
       AND ($4::uuid IS NULL OR id <> $4::uuid)`,
    [params.vehicleId, prevFull.client_occurred_at, params.occurredAtIso, params.excludeFuelId ?? null]
  );

  const totalLitres = Number(partialsRes.rows[0]?.sum_litres ?? 0) + params.currentLitres;
  if (totalLitres <= 0) return null;

  return Number((distanceKm / totalLitres).toFixed(2));
}

export async function createFuelEntry(params: {
  user: FleetUserRow;
  vehicleId: string;
  originalQuantity: number;
  originalUnit: FuelUnit;
  costPerLitre: number;
  totalCost?: number | null;
  isFullTank: boolean;
  fuelStation: string;
  receiptOrCouponNo?: string | null;
  odometerKm: number;
  receiptPhotoKey?: string | null;
  idempotencyKey?: string | null;
  clientOccurredAt?: string | null;
  request?: Request;
}) {
  const idempotencyKey = params.idempotencyKey || crypto.randomUUID();
  const occurredAt = params.clientOccurredAt ? new Date(params.clientOccurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw new DomainError("Invalid client_occurred_at timestamp.", 400);
  }
  const occurredAtIso = occurredAt.toISOString();
  const litresNormalized = normalizeLitres(params.originalQuantity, params.originalUnit);
  const totalCost =
    params.totalCost !== undefined && params.totalCost !== null
      ? Number(params.totalCost.toFixed(2))
      : Number((litresNormalized * params.costPerLitre).toFixed(2));

  return withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT * FROM public.fuel_entries WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (existing.rows[0]) {
      return { fuelEntry: existing.rows[0], duplicateIgnored: true, anomalies: [] };
    }

    const vehicleRes = await client.query<{
      id: string;
      registration_number: string;
      tank_capacity_litres: string;
      expected_km_per_litre_min: string | null;
      expected_km_per_litre_max: string | null;
      current_odometer_km: string;
      odometer_status: string;
      assigned_department_id: string | null;
    }>(
      `SELECT id, registration_number, tank_capacity_litres::text,
              expected_km_per_litre_min::text, expected_km_per_litre_max::text,
              current_odometer_km::text, odometer_status, assigned_department_id
       FROM public.vehicles
       WHERE id = $1 AND archived_at IS NULL
       LIMIT 1`,
      [params.vehicleId]
    );
    const vehicle = vehicleRes.rows[0];
    if (!vehicle) {
      throw new DomainError("Vehicle not found.", 404);
    }

    const departmentId = await resolveDepartmentId(client, vehicle.assigned_department_id, params.user.department_id);

    const computedKmPerLitre = params.isFullTank
      ? await computeFullTankEfficiency(client, {
          vehicleId: vehicle.id,
          currentOdometerKm: params.odometerKm,
          currentLitres: litresNormalized,
          occurredAtIso,
        })
      : null;

    const prevFuelRes = await client.query<{
      id: string;
      odometer_km: string;
      litres_normalized: string;
      client_occurred_at: string;
    }>(
      `SELECT id, odometer_km::text, litres_normalized::text, client_occurred_at::text
       FROM public.fuel_entries
       WHERE vehicle_id = $1
         AND approval_status IN ('submitted', 'approved')
         AND archived_at IS NULL
         AND client_occurred_at <= $2
       ORDER BY client_occurred_at DESC
       LIMIT 1`,
      [vehicle.id, occurredAtIso]
    );
    const prevFuel = prevFuelRes.rows[0] ?? null;

    const insertRes = await client.query(
      `INSERT INTO public.fuel_entries (
         idempotency_key, driver_id, vehicle_id, department_id_snapshot,
         original_quantity, original_unit, litres_normalized,
         cost_per_litre, total_cost, is_full_tank, fuel_station,
         receipt_or_coupon_no, odometer_km, receipt_photo_key,
         approval_status, computed_km_per_litre, client_occurred_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'submitted',$15,$16)
       RETURNING *`,
      [
        idempotencyKey,
        params.user.id,
        vehicle.id,
        departmentId,
        params.originalQuantity,
        params.originalUnit,
        litresNormalized,
        params.costPerLitre,
        totalCost,
        params.isFullTank,
        params.fuelStation,
        params.receiptOrCouponNo ?? null,
        params.odometerKm,
        params.receiptPhotoKey ?? null,
        computedKmPerLitre,
        occurredAtIso,
      ]
    );
    const fuelEntry = insertRes.rows[0];

    const tankCapacity = Number(vehicle.tank_capacity_litres);
    const expectedMin = vehicle.expected_km_per_litre_min ? Number(vehicle.expected_km_per_litre_min) : null;
    const anomaliesToCreate: Array<{ flagType: string; severity: "low" | "medium" | "high"; details: Record<string, unknown> }> = [];

    // 1. Exceeds tank capacity (> 105% of tank)
    if (litresNormalized > tankCapacity * 1.05) {
      anomaliesToCreate.push({
        flagType: "exceeds_tank_capacity",
        severity: "high",
        details: { litres_entered: litresNormalized, tank_capacity_litres: tankCapacity },
      });
    }

    // 2. Odometer rollback relative to prior event-time fuel entry
    if (vehicle.odometer_status === "working" && prevFuel && params.odometerKm < Number(prevFuel.odometer_km)) {
      anomaliesToCreate.push({
        flagType: "odometer_rollback",
        severity: "high",
        details: {
          previous_fuel_id: prevFuel.id,
          previous_odometer_km: Number(prevFuel.odometer_km),
          entered_odometer_km: params.odometerKm,
        },
      });
    }

    // 3. Rapid repeat fill-up (within 24 hours & short distance or large repeat fill)
    if (prevFuel) {
      const hoursApart = (occurredAt.getTime() - new Date(prevFuel.client_occurred_at).getTime()) / 3_600_000;
      const kmApart = Math.abs(params.odometerKm - Number(prevFuel.odometer_km));
      if (hoursApart >= 0 && hoursApart <= 24 && (kmApart < 30 || litresNormalized >= tankCapacity * 0.4)) {
        anomaliesToCreate.push({
          flagType: "rapid_repeat_fillup",
          severity: "medium",
          details: {
            previous_fuel_id: prevFuel.id,
            hours_apart: Number(hoursApart.toFixed(1)),
            distance_between_km: Number(kmApart.toFixed(1)),
          },
        });
      }
    }

    // 4. Fuel entered for vehicle with no trips logged in past 7 days (when prior fuel history exists)
    if (prevFuel) {
      const recentTrips = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM public.trips
         WHERE vehicle_id = $1
           AND archived_at IS NULL
           AND status <> 'cancelled'
           AND client_started_at >= ($2::timestamptz - INTERVAL '7 days')
           AND client_started_at <= $2::timestamptz`,
        [vehicle.id, occurredAtIso]
      );
      if (Number(recentTrips.rows[0]?.count ?? 0) === 0) {
        anomaliesToCreate.push({
          flagType: "fuel_without_trips",
          severity: "medium",
          details: { lookback_days: 7, trips_found: 0 },
        });
      }
    }

    // 5. Low fuel efficiency compared to vehicle baseline
    if (computedKmPerLitre !== null && expectedMin !== null && computedKmPerLitre < expectedMin * 0.85) {
      anomaliesToCreate.push({
        flagType: "low_fuel_efficiency",
        severity: computedKmPerLitre < expectedMin * 0.65 ? "high" : "medium",
        details: {
          computed_km_per_litre: computedKmPerLitre,
          expected_km_per_litre_min: expectedMin,
        },
      });
    }

    const createdAnomalies = [];
    for (const anomaly of anomaliesToCreate) {
      const flagRes = await client.query(
        `INSERT INTO public.anomaly_flags (vehicle_id, driver_id, fuel_entry_id, flag_type, severity, details_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING id, flag_type, severity, details_json, status`,
        [vehicle.id, params.user.id, fuelEntry.id, anomaly.flagType, anomaly.severity, JSON.stringify(anomaly.details)]
      );
      createdAnomalies.push(flagRes.rows[0]);

      await client.query(
        `INSERT INTO public.alerts (target_role, department_id, alert_type, title, message, entity_type, entity_id, dedupe_key)
         VALUES ('fleet_officer', $1, 'anomaly_raised', $2, $3, 'anomaly_flag', $4, $5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          departmentId,
          `Fuel review flagged (${vehicle.registration_number})`,
          `${anomaly.flagType.replaceAll("_", " ")} detected on fuel entry by ${params.user.full_name}.`,
          flagRes.rows[0].id,
          `anomaly:${flagRes.rows[0].id}`,
        ]
      );
    }

    if (vehicle.odometer_status === "working") {
      await client.query(
        `UPDATE public.vehicles
         SET current_odometer_km = GREATEST(current_odometer_km, $2), updated_at = NOW()
         WHERE id = $1`,
        [vehicle.id, params.odometerKm]
      );
    }

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "FUEL_CREATE",
        entityType: "fuel_entry",
        entityId: fuelEntry.id,
        afterData: {
          vehicle_id: vehicle.id,
          litres_normalized: litresNormalized,
          total_cost: totalCost,
          is_full_tank: params.isFullTank,
          computed_km_per_litre: computedKmPerLitre,
          anomalies: createdAnomalies.map((a) => a.flag_type),
        },
        request: params.request,
      },
      client
    );

    return { fuelEntry, duplicateIgnored: false, anomalies: createdAnomalies };
  });
}

export async function updateFuelEntryForCorrection(params: {
  user: FleetUserRow;
  fuelId: string;
  originalQuantity?: number | null;
  originalUnit?: FuelUnit | null;
  costPerLitre?: number | null;
  totalCost?: number | null;
  isFullTank?: boolean | null;
  fuelStation?: string | null;
  receiptOrCouponNo?: string | null;
  odometerKm?: number | null;
  receiptPhotoKey?: string | null;
  request?: Request;
}) {
  return withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT * FROM public.fuel_entries WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
      [params.fuelId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new DomainError("Fuel entry not found.", 404);
    if (existing.driver_id !== params.user.id) {
      throw new DomainError("Forbidden: you can only correct your own fuel entries.", 403);
    }
    if (existing.approval_status !== "needs_correction") {
      throw new DomainError(
        `Fuel entry is '${existing.approval_status}' and cannot be edited unless marked 'needs_correction'.`,
        409
      );
    }

    const quantity = params.originalQuantity ?? Number(existing.original_quantity);
    const unit = (params.originalUnit ?? existing.original_unit) as FuelUnit;
    const costPerLitre = params.costPerLitre ?? Number(existing.cost_per_litre);
    const isFullTank = params.isFullTank ?? Boolean(existing.is_full_tank);
    const odometerKm = params.odometerKm ?? Number(existing.odometer_km);
    const litresNormalized = normalizeLitres(quantity, unit);
    const totalCost =
      params.totalCost !== undefined && params.totalCost !== null
        ? Number(params.totalCost.toFixed(2))
        : Number((litresNormalized * costPerLitre).toFixed(2));

    const computedKmPerLitre = isFullTank
      ? await computeFullTankEfficiency(client, {
          vehicleId: existing.vehicle_id,
          currentOdometerKm: odometerKm,
          currentLitres: litresNormalized,
          occurredAtIso: new Date(existing.client_occurred_at).toISOString(),
          excludeFuelId: existing.id,
        })
      : null;

    const updatedRes = await client.query(
      `UPDATE public.fuel_entries
       SET original_quantity = $2,
           original_unit = $3,
           litres_normalized = $4,
           cost_per_litre = $5,
           total_cost = $6,
           is_full_tank = $7,
           fuel_station = COALESCE($8, fuel_station),
           receipt_or_coupon_no = COALESCE($9, receipt_or_coupon_no),
           odometer_km = $10,
           receipt_photo_key = COALESCE($11, receipt_photo_key),
           computed_km_per_litre = $12,
           approval_status = 'submitted',
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        existing.id,
        quantity,
        unit,
        litresNormalized,
        costPerLitre,
        totalCost,
        isFullTank,
        params.fuelStation ?? null,
        params.receiptOrCouponNo ?? null,
        odometerKm,
        params.receiptPhotoKey ?? null,
        computedKmPerLitre,
      ]
    );

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "FUEL_RESUBMIT",
        entityType: "fuel_entry",
        entityId: existing.id,
        beforeData: existing,
        afterData: updatedRes.rows[0],
        request: params.request,
      },
      client
    );

    return updatedRes.rows[0];
  });
}

export async function reviewFuelEntry(params: {
  reviewer: FleetUserRow;
  fuelId: string;
  decision: "approved" | "needs_correction" | "rejected";
  reviewNote?: string | null;
  request?: Request;
}) {
  if ((params.decision === "needs_correction" || params.decision === "rejected") && !params.reviewNote?.trim()) {
    throw new DomainError("A review_note is required when requesting correction or rejecting.", 400);
  }

  return withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT * FROM public.fuel_entries WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
      [params.fuelId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new DomainError("Fuel entry not found.", 404);

    if (existing.approval_status === "approved" || existing.approval_status === "rejected") {
      throw new DomainError(`Fuel entry is already finalized as '${existing.approval_status}'.`, 409);
    }

    const updatedRes = await client.query(
      `UPDATE public.fuel_entries
       SET approval_status = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           review_note = $4,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [existing.id, params.decision, params.reviewer.id, params.reviewNote?.trim() ?? null]
    );

    await recordAuditLog(
      {
        actorId: params.reviewer.id,
        actorRole: params.reviewer.role,
        action: `FUEL_${params.decision.toUpperCase()}`,
        entityType: "fuel_entry",
        entityId: existing.id,
        beforeData: {
          approval_status: existing.approval_status,
          review_note: existing.review_note ?? null,
        },
        afterData: {
          approval_status: params.decision,
          review_note: params.reviewNote?.trim() ?? null,
        },
        request: params.request,
      },
      client
    );

    return updatedRes.rows[0];
  });
}
