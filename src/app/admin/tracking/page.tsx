import { auth } from "@/lib/auth/server";
import { query, syncFleetUser } from "@/lib/db";
import { isUuid } from "@/lib/validation";
import type { TrackedTripBreadcrumb, TrackedTripRow } from "@/app/api/v1/tracking/route";
import { TrackingView, type TrackingLocationItem } from "./tracking-view";

export const dynamic = "force-dynamic";

export default async function AdminTrackingPage({
  searchParams,
}: {
  searchParams: Promise<{ trip?: string }>;
}) {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  const resolvedSearchParams = await searchParams;
  const requestedTripId =
    resolvedSearchParams.trip && isUuid(resolvedSearchParams.trip) ? resolvedSearchParams.trip : null;

  const params: unknown[] = [];
  const clauses = ["t.archived_at IS NULL"];
  if (user.role === "department_head") {
    if (!user.department_id) {
      return <TrackingView initialLocations={[]} initialTrips={[]} />;
    }
    params.push(user.department_id);
    clauses.push(`t.department_id_snapshot = $${params.length}`);
  }

  let orderPrefix = "(t.status = 'in_progress') DESC,";
  if (requestedTripId) {
    params.push(requestedTripId);
    orderPrefix = `(t.id = $${params.length}::uuid) DESC, ${orderPrefix}`;
  }

  const [locationsRes, tripsRes] = await Promise.all([
    query<TrackingLocationItem>(
      `SELECT id, name, category, latitude, longitude, radius_meters
       FROM public.uhas_locations
       WHERE is_active = TRUE AND archived_at IS NULL
       ORDER BY name ASC`
    ),
    query<Omit<TrackedTripRow, "breadcrumbs">>(
      `SELECT
         t.id,
         t.vehicle_id,
         v.registration_number AS vehicle_registration,
         v.make AS vehicle_make,
         v.model AS vehicle_model,
         t.driver_id,
         u.full_name AS driver_name,
         t.department_id_snapshot AS department_id,
         d.name AS department_name,
         t.purpose,
         t.start_place_name,
         t.end_place_name,
         t.start_lat,
         t.start_lng,
         t.end_lat,
         t.end_lng,
         t.start_odometer_km::text,
         t.end_odometer_km::text,
         t.official_distance_km::text,
         t.gps_checkpoint_distance_km::text,
         t.gps_breadcrumb_distance_km::text,
         t.status,
         t.client_started_at::text,
         t.client_ended_at::text
       FROM public.trips t
       JOIN public.vehicles v ON v.id = t.vehicle_id
       JOIN public.users u ON u.id = t.driver_id
       JOIN public.departments d ON d.id = t.department_id_snapshot
       WHERE ${clauses.join(" AND ")}
       ORDER BY ${orderPrefix} t.client_started_at DESC
       LIMIT 40`,
      params
    ),
  ]);

  const tripIds = tripsRes.rows.map((r) => r.id);
  const breadcrumbsByTrip = new Map<string, TrackedTripBreadcrumb[]>();

  if (tripIds.length > 0) {
    const bcRes = await query<{
      trip_id: string;
      latitude: number;
      longitude: number;
      accuracy_meters: number | null;
      recorded_at: string;
    }>(
      `SELECT trip_id, latitude, longitude, accuracy_meters, recorded_at::text
       FROM public.trip_breadcrumbs
       WHERE trip_id = ANY($1::uuid[])
       ORDER BY recorded_at ASC`,
      [tripIds]
    );
    for (const row of bcRes.rows) {
      const list = breadcrumbsByTrip.get(row.trip_id) ?? [];
      list.push({
        lat: Number(row.latitude),
        lng: Number(row.longitude),
        accuracy_meters: row.accuracy_meters,
        recorded_at: row.recorded_at,
      });
      breadcrumbsByTrip.set(row.trip_id, list);
    }
  }

  const trips: TrackedTripRow[] = tripsRes.rows.map((t) => ({
    ...t,
    start_lat: t.start_lat !== null ? Number(t.start_lat) : null,
    start_lng: t.start_lng !== null ? Number(t.start_lng) : null,
    end_lat: t.end_lat !== null ? Number(t.end_lat) : null,
    end_lng: t.end_lng !== null ? Number(t.end_lng) : null,
    breadcrumbs: breadcrumbsByTrip.get(t.id) ?? [],
  }));

  return (
    <TrackingView
      initialLocations={locationsRes.rows}
      initialTrips={trips}
      initialSelectedTripId={requestedTripId}
    />
  );
}
