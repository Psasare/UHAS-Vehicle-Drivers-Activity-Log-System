import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAuthUser } from "@/lib/auth/rbac";
import { CHECKLIST_KEYS, TRIP_PURPOSES } from "@/lib/driver-logic";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const today = new Date().toISOString().slice(0, 10);

  const [vehiclesRes, openShiftRes, locationsRes] = await Promise.all([
    query(
      `SELECT
         v.id,
         v.registration_number,
         v.make,
         v.model,
         v.vehicle_type,
         v.fuel_type,
         v.tank_capacity_litres::text,
         v.current_odometer_km::text,
         v.odometer_status,
         v.assigned_driver_id,
         v.assigned_department_id
       FROM public.vehicles v
       WHERE v.archived_at IS NULL
         AND (
           v.assigned_driver_id = $1
           OR v.assigned_department_id = $2
           OR $3 IN ('fleet_officer', 'it_admin', 'supervisory_admin')
         )
       ORDER BY (v.assigned_driver_id = $1) DESC, v.registration_number ASC`,
      [user.id, user.department_id, user.role]
    ),
    query(
      `SELECT
         s.id,
         s.vehicle_id,
         v.registration_number AS vehicle_registration,
         v.make AS vehicle_make,
         v.model AS vehicle_model,
         v.current_odometer_km::text AS vehicle_current_odometer_km,
         v.odometer_status AS vehicle_odometer_status,
         s.work_date::text,
         s.opening_odometer_km::text,
         s.status,
         s.checklist_json,
         s.has_checklist_problem,
         s.condition_notes,
         s.client_checked_in_at::text
       FROM public.daily_shifts s
       JOIN public.vehicles v ON v.id = s.vehicle_id
       WHERE s.driver_id = $1 AND s.status = 'open' AND s.archived_at IS NULL
       LIMIT 1`,
      [user.id]
    ),
    query(
      `SELECT id, name, category, latitude, longitude, radius_meters
       FROM public.uhas_locations
       WHERE is_active = TRUE AND archived_at IS NULL
       ORDER BY name ASC`
    ),
  ]);

  const openShift = openShiftRes.rows[0] ?? null;
  let activeTrip: { id: string; status: string } | null = null;
  let shiftTrips: unknown[] = [];
  let shiftLogs: unknown[] = [];
  let activeTripBreadcrumbs: Array<{ lat: number; lng: number; recorded_at: string }> = [];

  if (openShift) {
    const [tripsRes, logsRes] = await Promise.all([
      query(
        `SELECT
           id, purpose, start_place_name, end_place_name,
           start_lat, start_lng, end_lat, end_lng,
           start_odometer_km::text, end_odometer_km::text,
           gps_checkpoint_distance_km::text, gps_breadcrumb_distance_km::text,
           official_distance_km::text, passengers_summary, notes, status,
           client_started_at::text, client_ended_at::text
         FROM public.trips
         WHERE shift_id = $1 AND archived_at IS NULL
         ORDER BY client_started_at DESC`,
        [openShift.id]
      ),
      query(
        `SELECT
           id, shift_id, vehicle_id, log_type, severity, title, notes,
           location_name, latitude, longitude, photo_key, client_occurred_at::text
         FROM public.driver_shift_logs
         WHERE shift_id = $1 AND archived_at IS NULL
         ORDER BY client_occurred_at DESC`,
        [openShift.id]
      ),
    ]);
    shiftTrips = tripsRes.rows;
    shiftLogs = logsRes.rows;
    activeTrip = (tripsRes.rows.find((t) => t.status === "in_progress") as { id: string; status: string } | undefined) ?? null;

    if (activeTrip) {
      const bcRes = await query<{ latitude: number; longitude: number; recorded_at: string }>(
        `SELECT latitude, longitude, recorded_at::text
         FROM public.trip_breadcrumbs
         WHERE trip_id = $1
         ORDER BY recorded_at ASC
         LIMIT 200`,
        [activeTrip.id]
      );
      activeTripBreadcrumbs = bcRes.rows.map((r) => ({
        lat: Number(r.latitude),
        lng: Number(r.longitude),
        recorded_at: r.recorded_at,
      }));
    }
  }

  return NextResponse.json({
    driver: {
      id: user.id,
      auth_user_id: user.auth_user_id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      department_id: user.department_id,
    },
    today,
    assigned_vehicle: vehiclesRes.rows.find((v) => v.assigned_driver_id === user.id) ?? vehiclesRes.rows[0] ?? null,
    available_vehicles: vehiclesRes.rows,
    active_shift: openShift
      ? { ...openShift, is_from_prior_day: openShift.work_date < today }
      : null,
    active_trip: activeTrip,
    active_trip_breadcrumbs: activeTripBreadcrumbs,
    shift_trips: shiftTrips,
    shift_logs: shiftLogs,
    uhas_locations: locationsRes.rows,
    checklist_keys: CHECKLIST_KEYS,
    trip_purposes: TRIP_PURPOSES,
  });
}
