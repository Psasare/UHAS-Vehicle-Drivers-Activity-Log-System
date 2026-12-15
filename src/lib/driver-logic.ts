import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { withTransaction, type FleetUserRow } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  calculateBreadcrumbDistanceKm,
  filterBreadcrumbs,
  haversineKm,
  matchUhasLocation,
  type BreadcrumbPoint,
  type GeoLocationRecord,
} from "@/lib/geo";

export const CHECKLIST_KEYS = [
  "tyres",
  "lights",
  "oil",
  "brakes",
  "warning_lights",
  "body_damage",
] as const;

export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];
export type ChecklistValue = "ok" | "problem";
export type ChecklistPayload = Partial<Record<ChecklistKey, ChecklistValue>>;

export const TRIP_PURPOSES = [
  { value: "staff_transport", label: "Staff Transport" },
  { value: "delivery", label: "Delivery / Supplies" },
  { value: "official_errand", label: "Official Errand" },
  { value: "clinical_outreach", label: "Clinical / Teaching Outreach" },
  { value: "airport_pickup", label: "Airport / Official Pickup" },
  { value: "maintenance_run", label: "Workshop / Maintenance Run" },
  { value: "other", label: "Other Official Duty" },
] as const;

export class DomainError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status = 400, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function normalizeChecklist(raw: unknown): {
  checklist: Record<ChecklistKey, ChecklistValue>;
  problems: ChecklistKey[];
} {
  const input = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const checklist = {} as Record<ChecklistKey, ChecklistValue>;
  const problems: ChecklistKey[] = [];

  for (const key of CHECKLIST_KEYS) {
    const val = input[key] === "problem" ? "problem" : "ok";
    checklist[key] = val;
    if (val === "problem") problems.push(key);
  }
  return { checklist, problems };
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

async function loadActiveLocations(client: PoolClient): Promise<GeoLocationRecord[]> {
  const { rows } = await client.query<GeoLocationRecord>(
    `SELECT id, name, category, latitude, longitude, radius_meters
     FROM public.uhas_locations
     WHERE is_active = TRUE AND archived_at IS NULL`
  );
  return rows;
}

export async function checkInShift(params: {
  user: FleetUserRow;
  vehicleId: string;
  openingOdometerKm: number;
  checklist?: unknown;
  conditionNotes?: string | null;
  idempotencyKey?: string | null;
  clientOccurredAt?: string | null;
  flagPriorUnclosed?: boolean;
  request?: Request;
}) {
  const idempotencyKey = params.idempotencyKey || crypto.randomUUID();
  const occurredAt = params.clientOccurredAt ? new Date(params.clientOccurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw new DomainError("Invalid client_occurred_at timestamp.", 400);
  }
  const workDate = occurredAt.toISOString().slice(0, 10);
  const { checklist, problems } = normalizeChecklist(params.checklist);
  const hasChecklistProblem = problems.length > 0;

  return withTransaction(async (client) => {
    const existingByKey = await client.query(
      `SELECT * FROM public.daily_shifts WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (existingByKey.rows[0]) {
      return { shift: existingByKey.rows[0], duplicateIgnored: true, issueReport: null };
    }

    const vehicleRes = await client.query<{
      id: string;
      registration_number: string;
      current_odometer_km: string;
      odometer_status: string;
      assigned_department_id: string | null;
    }>(
      `SELECT id, registration_number, current_odometer_km::text, odometer_status, assigned_department_id
       FROM public.vehicles
       WHERE id = $1 AND archived_at IS NULL
       LIMIT 1`,
      [params.vehicleId]
    );
    const vehicle = vehicleRes.rows[0];
    if (!vehicle) {
      throw new DomainError("Selected vehicle was not found.", 404);
    }

    const openDriverShift = await client.query(
      `SELECT id, work_date::text, vehicle_id, opening_odometer_km::text
       FROM public.daily_shifts
       WHERE driver_id = $1 AND status = 'open' AND archived_at IS NULL
       LIMIT 1`,
      [params.user.id]
    );

    if (openDriverShift.rows[0]) {
      const prior = openDriverShift.rows[0];
      if (prior.work_date < workDate && params.flagPriorUnclosed) {
        await client.query(
          `UPDATE public.trips
           SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || 'Auto-closed with unclosed prior shift', updated_at = NOW()
           WHERE shift_id = $1 AND status = 'in_progress' AND archived_at IS NULL`,
          [prior.id]
        );
        await client.query(
          `UPDATE public.daily_shifts
           SET status = 'flagged_unclosed', updated_at = NOW()
           WHERE id = $1`,
          [prior.id]
        );
        await client.query(
          `INSERT INTO public.anomaly_flags (vehicle_id, driver_id, flag_type, severity, details_json)
           VALUES ($1, $2, 'unclosed_shift', 'medium', $3::jsonb)`,
          [prior.vehicle_id, params.user.id, JSON.stringify({ shift_id: prior.id, work_date: prior.work_date })]
        );
        await client.query(
          `INSERT INTO public.alerts (target_role, department_id, alert_type, title, message, entity_type, entity_id, dedupe_key)
           VALUES ('fleet_officer', $1, 'unclosed_shift', $2, $3, 'daily_shift', $4, $5)
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            params.user.department_id,
            `Unclosed shift (${prior.work_date})`,
            `${params.user.full_name} started a new shift without closing their ${prior.work_date} shift.`,
            prior.id,
            `unclosed_shift:${prior.id}`,
          ]
        );
      } else {
        throw new DomainError(
          `You still have an open shift from ${prior.work_date}. Close it before checking in again.`,
          409,
          { open_shift: prior }
        );
      }
    }

    const openVehicleShift = await client.query(
      `SELECT s.id, u.full_name AS driver_name
       FROM public.daily_shifts s
       JOIN public.users u ON u.id = s.driver_id
       WHERE s.vehicle_id = $1 AND s.status = 'open' AND s.archived_at IS NULL
       LIMIT 1`,
      [vehicle.id]
    );
    if (openVehicleShift.rows[0]) {
      throw new DomainError(
        `Vehicle ${vehicle.registration_number} is currently checked out to ${openVehicleShift.rows[0].driver_name}.`,
        409
      );
    }

    const departmentId = await resolveDepartmentId(client, vehicle.assigned_department_id, params.user.department_id);
    const prevOdometer = Number(vehicle.current_odometer_km);

    const shiftRes = await client.query(
      `INSERT INTO public.daily_shifts (
         idempotency_key, driver_id, vehicle_id, department_id_snapshot, work_date,
         opening_odometer_km, status, checklist_json, has_checklist_problem,
         condition_notes, client_checked_in_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'open', $7::jsonb, $8, $9, $10)
       RETURNING *`,
      [
        idempotencyKey,
        params.user.id,
        vehicle.id,
        departmentId,
        workDate,
        params.openingOdometerKm,
        JSON.stringify(checklist),
        hasChecklistProblem,
        params.conditionNotes ?? null,
        occurredAt.toISOString(),
      ]
    );
    const shift = shiftRes.rows[0];

    if (vehicle.odometer_status === "working" && params.openingOdometerKm < prevOdometer) {
      await client.query(
        `INSERT INTO public.anomaly_flags (vehicle_id, driver_id, flag_type, severity, details_json)
         VALUES ($1, $2, 'odometer_rollback', 'high', $3::jsonb)`,
        [
          vehicle.id,
          params.user.id,
          JSON.stringify({
            source: "shift_check_in",
            shift_id: shift.id,
            previous_odometer_km: prevOdometer,
            entered_odometer_km: params.openingOdometerKm,
          }),
        ]
      );
    } else if (params.openingOdometerKm > prevOdometer) {
      await client.query(
        `UPDATE public.vehicles SET current_odometer_km = $2, updated_at = NOW() WHERE id = $1`,
        [vehicle.id, params.openingOdometerKm]
      );
    }

    let issueReport = null;
    if (hasChecklistProblem) {
      const description = `Pre-trip checklist problem(s): ${problems.join(", ")}${
        params.conditionNotes ? `: ${params.conditionNotes}` : ""
      }`;
      const issueRes = await client.query(
        `INSERT INTO public.maintenance_entries (
           idempotency_key, vehicle_id, reported_by_driver_id, shift_id, department_id_snapshot,
           work_type, description, cost, odometer_km, approval_status, client_occurred_at
         )
         VALUES ($1, $2, $3, $4, $5, 'driver_issue_report', $6, 0, $7, 'submitted', $8)
         RETURNING id, work_type, description, approval_status`,
        [
          crypto.randomUUID(),
          vehicle.id,
          params.user.id,
          shift.id,
          departmentId,
          description,
          params.openingOdometerKm,
          occurredAt.toISOString(),
        ]
      );
      issueReport = issueRes.rows[0];

      await client.query(
        `INSERT INTO public.alerts (target_role, department_id, alert_type, title, message, entity_type, entity_id, dedupe_key)
         VALUES ('fleet_officer', $1, 'checklist_problem', $2, $3, 'maintenance_entry', $4, $5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          departmentId,
          `Pre-trip issue on ${vehicle.registration_number}`,
          `${params.user.full_name} reported: ${description}`,
          issueReport.id,
          `checklist_problem:${shift.id}`,
        ]
      );
    }

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "SHIFT_CHECK_IN",
        entityType: "daily_shift",
        entityId: shift.id,
        afterData: { shift_id: shift.id, vehicle_id: vehicle.id, has_checklist_problem: hasChecklistProblem },
        request: params.request,
      },
      client
    );

    return { shift, duplicateIgnored: false, issueReport };
  });
}

export async function checkOutShift(params: {
  user: FleetUserRow;
  shiftId: string;
  closingOdometerKm: number | null;
  markUnclosed?: boolean;
  conditionNotes?: string | null;
  clientOccurredAt?: string | null;
  request?: Request;
}) {
  const occurredAt = params.clientOccurredAt ? new Date(params.clientOccurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw new DomainError("Invalid client_occurred_at timestamp.", 400);
  }

  return withTransaction(async (client) => {
    const shiftRes = await client.query<{
      id: string;
      driver_id: string;
      vehicle_id: string;
      department_id_snapshot: string;
      work_date: string;
      opening_odometer_km: string;
      status: string;
    }>(
      `SELECT id, driver_id, vehicle_id, department_id_snapshot, work_date::text, opening_odometer_km::text, status
       FROM public.daily_shifts
       WHERE id = $1 AND archived_at IS NULL
       LIMIT 1`,
      [params.shiftId]
    );
    const shift = shiftRes.rows[0];
    if (!shift) {
      throw new DomainError("Shift not found.", 404);
    }
    if (shift.driver_id !== params.user.id && !["fleet_officer", "it_admin", "supervisory_admin"].includes(params.user.role)) {
      throw new DomainError("Forbidden: you can only close your own shift.", 403);
    }
    if (shift.status !== "open") {
      return { shift, alreadyClosed: true };
    }

    const activeTrip = await client.query(
      `SELECT id FROM public.trips WHERE shift_id = $1 AND status = 'in_progress' AND archived_at IS NULL LIMIT 1`,
      [shift.id]
    );
    if (activeTrip.rows[0] && !params.markUnclosed) {
      throw new DomainError("End your active trip before checking out for the day.", 409);
    }

    const openingOdo = Number(shift.opening_odometer_km);

    if (params.markUnclosed) {
      if (activeTrip.rows[0]) {
        await client.query(
          `UPDATE public.trips
           SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || 'Shift closed as unknown odometer', updated_at = NOW()
           WHERE shift_id = $1 AND status = 'in_progress' AND archived_at IS NULL`,
          [shift.id]
        );
      }

      const updatedRes = await client.query(
        `UPDATE public.daily_shifts
         SET status = 'flagged_unclosed',
             condition_notes = COALESCE($2, condition_notes),
             client_checked_out_at = $3,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [shift.id, params.conditionNotes ?? null, occurredAt.toISOString()]
      );

      await client.query(
        `INSERT INTO public.anomaly_flags (vehicle_id, driver_id, flag_type, severity, details_json)
         VALUES ($1, $2, 'unclosed_shift', 'medium', $3::jsonb)`,
        [shift.vehicle_id, shift.driver_id, JSON.stringify({ shift_id: shift.id, work_date: shift.work_date })]
      );
      await client.query(
        `INSERT INTO public.alerts (target_role, department_id, alert_type, title, message, entity_type, entity_id, dedupe_key)
         VALUES ('fleet_officer', $1, 'unclosed_shift', $2, $3, 'daily_shift', $4, $5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          shift.department_id_snapshot,
          `Unclosed shift flagged (${shift.work_date})`,
          `${params.user.full_name} flagged shift ${shift.work_date} without a closing odometer reading.`,
          shift.id,
          `unclosed_shift:${shift.id}`,
        ]
      );

      await recordAuditLog(
        {
          actorId: params.user.id,
          actorRole: params.user.role,
          action: "SHIFT_FLAG_UNCLOSED",
          entityType: "daily_shift",
          entityId: shift.id,
          beforeData: { status: "open" },
          afterData: { status: "flagged_unclosed" },
          request: params.request,
        },
        client
      );
      return { shift: updatedRes.rows[0], alreadyClosed: false };
    }

    if (params.closingOdometerKm === null || !Number.isFinite(params.closingOdometerKm)) {
      throw new DomainError("closing_odometer_km is required to check out.", 400);
    }
    if (params.closingOdometerKm < openingOdo) {
      throw new DomainError(
        `Closing odometer (${params.closingOdometerKm}) cannot be lower than opening odometer (${openingOdo}).`,
        400
      );
    }

    const updatedRes = await client.query(
      `UPDATE public.daily_shifts
       SET closing_odometer_km = $2,
           status = 'closed',
           condition_notes = COALESCE($3, condition_notes),
           client_checked_out_at = $4,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [shift.id, params.closingOdometerKm, params.conditionNotes ?? null, occurredAt.toISOString()]
    );

    await client.query(
      `UPDATE public.vehicles
       SET current_odometer_km = GREATEST(current_odometer_km, $2), updated_at = NOW()
       WHERE id = $1`,
      [shift.vehicle_id, params.closingOdometerKm]
    );

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "SHIFT_CHECK_OUT",
        entityType: "daily_shift",
        entityId: shift.id,
        beforeData: { status: "open", opening_odometer_km: openingOdo },
        afterData: { status: "closed", closing_odometer_km: params.closingOdometerKm },
        request: params.request,
      },
      client
    );

    return { shift: updatedRes.rows[0], alreadyClosed: false };
  });
}

export async function startTrip(params: {
  user: FleetUserRow;
  shiftId?: string | null;
  purpose: string;
  startOdometerKm: number;
  startLat?: number | null;
  startLng?: number | null;
  startPlaceName?: string | null;
  passengersSummary?: string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
  clientStartedAt?: string | null;
  request?: Request;
}) {
  const idempotencyKey = params.idempotencyKey || crypto.randomUUID();
  const startedAt = params.clientStartedAt ? new Date(params.clientStartedAt) : new Date();
  if (Number.isNaN(startedAt.getTime())) {
    throw new DomainError("Invalid client_started_at timestamp.", 400);
  }

  return withTransaction(async (client) => {
    const existingByKey = await client.query(
      `SELECT * FROM public.trips WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (existingByKey.rows[0]) {
      return { trip: existingByKey.rows[0], duplicateIgnored: true };
    }

    const shiftRes = params.shiftId
      ? await client.query(
          `SELECT id, driver_id, vehicle_id, department_id_snapshot, status
           FROM public.daily_shifts
           WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
          [params.shiftId]
        )
      : await client.query(
          `SELECT id, driver_id, vehicle_id, department_id_snapshot, status
           FROM public.daily_shifts
           WHERE driver_id = $1 AND status = 'open' AND archived_at IS NULL LIMIT 1`,
          [params.user.id]
        );

    const shift = shiftRes.rows[0];
    if (!shift || shift.status !== "open") {
      throw new DomainError("You must check in for an open shift before starting a trip.", 409);
    }
    if (shift.driver_id !== params.user.id) {
      throw new DomainError("Forbidden: shift does not belong to current driver.", 403);
    }

    const inProgress = await client.query(
      `SELECT id FROM public.trips WHERE driver_id = $1 AND status = 'in_progress' AND archived_at IS NULL LIMIT 1`,
      [params.user.id]
    );
    if (inProgress.rows[0]) {
      throw new DomainError("Finish your active trip before starting another one.", 409);
    }

    const locations = await loadActiveLocations(client);
    const matched = matchUhasLocation(params.startLat, params.startLng, locations);
    const placeName =
      matched?.placeName ||
      params.startPlaceName?.trim() ||
      (typeof params.startLat === "number" && typeof params.startLng === "number"
        ? `GPS (${params.startLat.toFixed(4)}, ${params.startLng.toFixed(4)})`
        : "Unspecified start location");

    const tripRes = await client.query(
      `INSERT INTO public.trips (
         idempotency_key, shift_id, driver_id, vehicle_id, department_id_snapshot,
         purpose, start_location_id, start_place_name, start_lat, start_lng,
         start_odometer_km, passengers_summary, notes, status, client_started_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'in_progress',$14)
       RETURNING *`,
      [
        idempotencyKey,
        shift.id,
        params.user.id,
        shift.vehicle_id,
        shift.department_id_snapshot,
        params.purpose,
        matched?.locationId ?? null,
        placeName,
        params.startLat ?? null,
        params.startLng ?? null,
        params.startOdometerKm,
        params.passengersSummary ?? null,
        params.notes ?? null,
        startedAt.toISOString(),
      ]
    );
    const trip = tripRes.rows[0];

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "TRIP_START",
        entityType: "trip",
        entityId: trip.id,
        afterData: {
          trip_id: trip.id,
          shift_id: shift.id,
          start_place_name: placeName,
          start_odometer_km: params.startOdometerKm,
        },
        request: params.request,
      },
      client
    );

    return { trip, duplicateIgnored: false };
  });
}

export async function appendBreadcrumbs(params: {
  user: FleetUserRow;
  tripId: string;
  points: BreadcrumbPoint[];
}) {
  const validPoints = filterBreadcrumbs(params.points);
  if (validPoints.length === 0) {
    return { inserted: 0, filteredOut: params.points.length };
  }

  return withTransaction(async (client) => {
    const tripRes = await client.query<{ id: string; driver_id: string; status: string }>(
      `SELECT id, driver_id, status FROM public.trips WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
      [params.tripId]
    );
    const trip = tripRes.rows[0];
    if (!trip) throw new DomainError("Trip not found.", 404);
    if (trip.driver_id !== params.user.id) throw new DomainError("Forbidden.", 403);
    if (trip.status !== "in_progress") throw new DomainError("Cannot append breadcrumbs to a closed trip.", 409);

    for (const p of validPoints) {
      await client.query(
        `INSERT INTO public.trip_breadcrumbs (trip_id, latitude, longitude, accuracy_meters, speed_mps, recorded_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          trip.id,
          p.latitude,
          p.longitude,
          p.accuracy_meters ?? null,
          p.speed_mps ?? null,
          p.recorded_at || new Date().toISOString(),
        ]
      );
    }

    return { inserted: validPoints.length, filteredOut: params.points.length - validPoints.length };
  });
}

export async function endTrip(params: {
  user: FleetUserRow;
  tripId: string;
  endOdometerKm: number;
  endLat?: number | null;
  endLng?: number | null;
  endPlaceName?: string | null;
  notes?: string | null;
  clientEndedAt?: string | null;
  request?: Request;
}) {
  const endedAt = params.clientEndedAt ? new Date(params.clientEndedAt) : new Date();
  if (Number.isNaN(endedAt.getTime())) {
    throw new DomainError("Invalid client_ended_at timestamp.", 400);
  }

  return withTransaction(async (client) => {
    const tripRes = await client.query<{
      id: string;
      driver_id: string;
      vehicle_id: string;
      start_place_name: string;
      start_lat: number | null;
      start_lng: number | null;
      start_odometer_km: string;
      notes: string | null;
      status: string;
      odometer_status: string;
    }>(
      `SELECT t.id, t.driver_id, t.vehicle_id, t.start_place_name, t.start_lat, t.start_lng,
              t.start_odometer_km::text, t.notes, t.status, v.odometer_status
       FROM public.trips t
       JOIN public.vehicles v ON v.id = t.vehicle_id
       WHERE t.id = $1 AND t.archived_at IS NULL
       LIMIT 1`,
      [params.tripId]
    );
    const trip = tripRes.rows[0];
    if (!trip) throw new DomainError("Trip not found.", 404);
    if (trip.driver_id !== params.user.id && !["fleet_officer", "it_admin", "supervisory_admin"].includes(params.user.role)) {
      throw new DomainError("Forbidden.", 403);
    }
    if (trip.status !== "in_progress") {
      return { trip, alreadyCompleted: true, anomalyRaised: false };
    }

    const startOdo = Number(trip.start_odometer_km);
    if (params.endOdometerKm < startOdo) {
      throw new DomainError(
        `End odometer (${params.endOdometerKm}) cannot be lower than start odometer (${startOdo}).`,
        400
      );
    }

    const locations = await loadActiveLocations(client);
    const matched = matchUhasLocation(params.endLat, params.endLng, locations);
    const endPlaceName =
      matched?.placeName ||
      params.endPlaceName?.trim() ||
      (typeof params.endLat === "number" && typeof params.endLng === "number"
        ? `GPS (${params.endLat.toFixed(4)}, ${params.endLng.toFixed(4)})`
        : "Unspecified destination");

    const gpsCheckpointKm =
      typeof trip.start_lat === "number" &&
      typeof trip.start_lng === "number" &&
      typeof params.endLat === "number" &&
      typeof params.endLng === "number"
        ? haversineKm(trip.start_lat, trip.start_lng, params.endLat, params.endLng)
        : null;

    const crumbsRes = await client.query<BreadcrumbPoint>(
      `SELECT latitude, longitude, accuracy_meters, speed_mps, recorded_at::text
       FROM public.trip_breadcrumbs
       WHERE trip_id = $1
       ORDER BY recorded_at ASC`,
      [trip.id]
    );
    const gpsBreadcrumbKm = calculateBreadcrumbDistanceKm(crumbsRes.rows);

    const odoDistanceKm = Number((params.endOdometerKm - startOdo).toFixed(2));
    const combinedNotes = [trip.notes, params.notes?.trim()].filter(Boolean).join(" | ") || null;

    let officialDistanceKm = odoDistanceKm;
    if (trip.odometer_status === "faulty") {
      if (!combinedNotes) {
        throw new DomainError(
          "This vehicle's odometer is marked faulty. Please add a short note explaining the trip.",
          400
        );
      }
      officialDistanceKm = gpsBreadcrumbKm ?? gpsCheckpointKm ?? odoDistanceKm;
    }

    const updatedRes = await client.query(
      `UPDATE public.trips
       SET end_location_id = $2,
           end_place_name = $3,
           end_lat = $4,
           end_lng = $5,
           end_odometer_km = $6,
           gps_checkpoint_distance_km = $7,
           gps_breadcrumb_distance_km = $8,
           official_distance_km = $9,
           notes = $10,
           status = 'completed',
           client_ended_at = $11,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        trip.id,
        matched?.locationId ?? null,
        endPlaceName,
        params.endLat ?? null,
        params.endLng ?? null,
        params.endOdometerKm,
        gpsCheckpointKm,
        gpsBreadcrumbKm,
        officialDistanceKm,
        combinedNotes,
        endedAt.toISOString(),
      ]
    );

    if (trip.odometer_status === "working") {
      await client.query(
        `UPDATE public.vehicles
         SET current_odometer_km = GREATEST(current_odometer_km, $2), updated_at = NOW()
         WHERE id = $1`,
        [trip.vehicle_id, params.endOdometerKm]
      );
    }

    // Sanity check: flag impossible mismatch between GPS checkpoint lower-bound and odometer
    let anomalyRaised = false;
    if (trip.odometer_status === "working" && gpsCheckpointKm !== null) {
      const straightLineExceedsOdo = gpsCheckpointKm >= 5 && odoDistanceKm < gpsCheckpointKm * 0.5;
      const hugeOdoSameSpot = odoDistanceKm >= 15 && gpsCheckpointKm < 0.3 && (gpsBreadcrumbKm ?? 0) < 2;
      if (straightLineExceedsOdo || hugeOdoSameSpot) {
        anomalyRaised = true;
        await client.query(
          `INSERT INTO public.anomaly_flags (vehicle_id, driver_id, trip_id, flag_type, severity, details_json)
           VALUES ($1, $2, $3, 'gps_odometer_mismatch', 'medium', $4::jsonb)`,
          [
            trip.vehicle_id,
            trip.driver_id,
            trip.id,
            JSON.stringify({
              odometer_distance_km: odoDistanceKm,
              gps_checkpoint_distance_km: gpsCheckpointKm,
              gps_breadcrumb_distance_km: gpsBreadcrumbKm,
              reason: straightLineExceedsOdo ? "gps_exceeds_odometer" : "large_odometer_same_spot",
            }),
          ]
        );
      }
    }

    await recordAuditLog(
      {
        actorId: params.user.id,
        actorRole: params.user.role,
        action: "TRIP_END",
        entityType: "trip",
        entityId: trip.id,
        beforeData: {
          status: trip.status,
          start_place_name: trip.start_place_name,
          start_odometer_km: startOdo,
        },
        afterData: {
          status: "completed",
          start_place_name: trip.start_place_name,
          end_place_name: endPlaceName,
          end_odometer_km: params.endOdometerKm,
          official_distance_km: officialDistanceKm,
          gps_checkpoint_distance_km: gpsCheckpointKm,
          gps_breadcrumb_distance_km: gpsBreadcrumbKm,
          anomaly_raised: anomalyRaised,
        },
        request: params.request,
      },
      client
    );

    return { trip: updatedRes.rows[0], alreadyCompleted: false, anomalyRaised };
  });
}
