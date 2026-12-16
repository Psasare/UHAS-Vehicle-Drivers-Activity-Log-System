import { NextResponse } from "next/server";
import { ADMIN_VIEW_ROLES, requireRole } from "@/lib/auth/rbac";
import { query } from "@/lib/db";
import { isUuid, optionalDateString } from "@/lib/validation";

export interface ShiftTripSummary {
  id: string;
  shift_id: string;
  purpose: string;
  start_place_name: string;
  end_place_name: string | null;
  start_odometer_km: string;
  end_odometer_km: string | null;
  official_distance_km: string | null;
  passengers_summary: string | null;
  notes: string | null;
  status: string;
  client_started_at: string;
  client_ended_at: string | null;
}

export interface ShiftLogSummary {
  id: string;
  shift_id: string | null;
  log_type: string;
  severity: string;
  title: string;
  notes: string;
  location_name: string | null;
  photo_key: string | null;
  client_occurred_at: string;
}

export interface AdminShiftActivity {
  id: string;
  work_date: string;
  status: string;
  driver_id: string;
  driver_name: string;
  driver_staff_id: string | null;
  vehicle_id: string;
  vehicle_registration: string;
  vehicle_label: string;
  department_id: string;
  department_name: string;
  opening_odometer_km: string;
  closing_odometer_km: string | null;
  checklist_json: Record<string, unknown>;
  has_checklist_problem: boolean;
  condition_notes: string | null;
  client_checked_in_at: string;
  client_checked_out_at: string | null;
  trips: ShiftTripSummary[];
  logs: ShiftLogSummary[];
}

export async function GET(request: Request) {
  const authResult = await requireRole(ADMIN_VIEW_ROLES);
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const problemsOnly = searchParams.get("problems_only") === "true";
  const fromDate = optionalDateString(searchParams.get("from"));
  const toDate = optionalDateString(searchParams.get("to"));
  const departmentId = searchParams.get("department_id");
  const search = (searchParams.get("q") || "").trim();

  const where: string[] = ["s.archived_at IS NULL"];
  const params: unknown[] = [];

  if (user.role === "department_head") {
    params.push(user.department_id ?? "00000000-0000-0000-0000-000000000000");
    where.push(`s.department_id_snapshot = $${params.length}`);
  } else if (departmentId && isUuid(departmentId)) {
    params.push(departmentId);
    where.push(`s.department_id_snapshot = $${params.length}`);
  }

  if (status && ["open", "closed", "flagged_unclosed"].includes(status)) {
    params.push(status);
    where.push(`s.status = $${params.length}`);
  }

  if (problemsOnly) {
    where.push("s.has_checklist_problem = TRUE");
  }

  if (fromDate) {
    params.push(fromDate);
    where.push(`s.work_date >= $${params.length}::date`);
  }

  if (toDate) {
    params.push(toDate);
    where.push(`s.work_date <= $${params.length}::date`);
  }

  if (search) {
    params.push(`%${search}%`);
    const p = `$${params.length}`;
    where.push(
      `(u.full_name ILIKE ${p} OR COALESCE(u.staff_id, '') ILIKE ${p} OR v.registration_number ILIKE ${p} OR d.name ILIKE ${p} OR COALESCE(s.condition_notes, '') ILIKE ${p})`
    );
  }

  const shiftsRes = await query<Omit<AdminShiftActivity, "trips" | "logs">>(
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
     WHERE ${where.join(" AND ")}
     ORDER BY s.client_checked_in_at DESC
     LIMIT 120`,
    params
  );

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

  const shifts: AdminShiftActivity[] = shiftsRes.rows.map((s) => ({
    ...s,
    trips: tripsByShift.get(s.id) ?? [],
    logs: logsByShift.get(s.id) ?? [],
  }));

  return NextResponse.json({ shifts });
}
