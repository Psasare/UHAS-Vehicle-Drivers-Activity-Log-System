import { getCachedFleetUser } from "@/lib/auth/session-cache";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query } from "@/lib/db";
import type { AdminShiftActivity, ShiftLogSummary, ShiftTripSummary } from "@/app/api/v1/activities/route";
import { ActivitiesViewer } from "./activities-viewer";

export const dynamic = "force-dynamic";

export default async function AdminActivitiesPage() {
  const user = (await getCachedFleetUser())!;
  const isDeptScoped = user.role === "department_head";
  const scopeParams = isDeptScoped ? [user.department_id ?? "00000000-0000-0000-0000-000000000000"] : [];
  const scopeSql = isDeptScoped ? "AND s.department_id_snapshot = $1" : "";

  const [shiftsRes, deptsRes] = await Promise.all([
    query<Omit<AdminShiftActivity, "trips" | "logs">>(
      `SELECT
         s.id,
         s.work_date::text,
         s.status,
         s.driver_id,
         u.full_name AS driver_name,
         u.staff_id AS driver_staff_id,
         s.vehicle_id,
         v.registration_number AS vehicle_registration,
         (v.make || ' ' || v.model) AS vehicle_label,
         s.department_id_snapshot AS department_id,
         d.name AS department_name,
         s.opening_odometer_km::text,
         s.closing_odometer_km::text,
         s.checklist_json,
         s.has_checklist_problem,
         s.condition_notes,
         s.client_checked_in_at::text,
         s.client_checked_out_at::text
       FROM public.daily_shifts s
       JOIN public.users u ON u.id = s.driver_id
       JOIN public.vehicles v ON v.id = s.vehicle_id
       JOIN public.departments d ON d.id = s.department_id_snapshot
       WHERE s.archived_at IS NULL ${scopeSql}
       ORDER BY s.client_checked_in_at DESC
       LIMIT 100`,
      scopeParams
    ),
    query<{ id: string; name: string }>(
      `SELECT id, name FROM public.departments WHERE archived_at IS NULL ORDER BY name ASC`
    ),
  ]);

  const shiftIds = shiftsRes.rows.map((s) => s.id);
  const tripsByShift = new Map<string, ShiftTripSummary[]>();
  const logsByShift = new Map<string, ShiftLogSummary[]>();

  if (shiftIds.length > 0) {
    const [tripsRes, logsRes] = await Promise.all([
      query<ShiftTripSummary>(
        `SELECT
           t.id,
           t.shift_id,
           t.purpose,
           t.start_place_name,
           t.end_place_name,
           t.start_odometer_km::text,
           t.end_odometer_km::text,
           t.official_distance_km::text,
           t.passengers_summary,
           t.notes,
           t.status,
           t.client_started_at::text,
           t.client_ended_at::text
         FROM public.trips t
         WHERE t.archived_at IS NULL
           AND t.shift_id = ANY($1::uuid[])
         ORDER BY t.client_started_at ASC`,
        [shiftIds]
      ),
      query<ShiftLogSummary>(
        `SELECT
           l.id,
           l.shift_id,
           l.log_type,
           l.severity,
           l.title,
           l.notes,
           l.location_name,
           l.photo_key,
           l.client_occurred_at::text
         FROM public.driver_shift_logs l
         WHERE l.archived_at IS NULL
           AND l.shift_id = ANY($1::uuid[])
         ORDER BY l.client_occurred_at ASC`,
        [shiftIds]
      ),
    ]);
    for (const trip of tripsRes.rows) {
      const list = tripsByShift.get(trip.shift_id) ?? [];
      list.push(trip);
      tripsByShift.set(trip.shift_id, list);
    }
    for (const log of logsRes.rows) {
      if (!log.shift_id) continue;
      const list = logsByShift.get(log.shift_id) ?? [];
      list.push(log);
      logsByShift.set(log.shift_id, list);
    }
  }

  const initialShifts: AdminShiftActivity[] = shiftsRes.rows.map((s) => ({
    ...s,
    trips: tripsByShift.get(s.id) ?? [],
    logs: logsByShift.get(s.id) ?? [],
  }));

  return (
    <ActivitiesViewer
      initialShifts={initialShifts}
      departments={deptsRes.rows}
      canPickDepartment={!isDeptScoped}
      canManage={ADMIN_MANAGER_ROLES.includes(user.role)}
    />
  );
}
