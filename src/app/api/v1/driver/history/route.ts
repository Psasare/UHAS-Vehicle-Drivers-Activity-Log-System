import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAuthUser } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;

  const [shiftsRes, logsRes, fuelRes, expensesRes, alertsRes] = await Promise.all([
    query(
      `SELECT
         s.id,
         s.work_date::text,
         s.status,
         v.registration_number AS vehicle_registration,
         (v.make || ' ' || v.model) AS vehicle_label,
         s.opening_odometer_km::text,
         s.closing_odometer_km::text,
         s.has_checklist_problem,
         s.condition_notes,
         s.client_checked_in_at::text,
         s.client_checked_out_at::text,
         (SELECT COUNT(*)::int FROM public.trips t WHERE t.shift_id = s.id AND t.archived_at IS NULL) AS trip_count,
         (SELECT COALESCE(SUM(t.official_distance_km), 0)::text FROM public.trips t WHERE t.shift_id = s.id AND t.archived_at IS NULL AND t.status = 'completed') AS total_trip_km
       FROM public.daily_shifts s
       JOIN public.vehicles v ON v.id = s.vehicle_id
       WHERE s.driver_id = $1 AND s.archived_at IS NULL
       ORDER BY s.client_checked_in_at DESC
       LIMIT 40`,
      [user.id]
    ),
    query(
      `SELECT
         l.id,
         l.shift_id,
         v.registration_number AS vehicle_registration,
         l.log_type,
         l.severity,
         l.title,
         l.notes,
         l.location_name,
         l.photo_key,
         l.client_occurred_at::text
       FROM public.driver_shift_logs l
       LEFT JOIN public.vehicles v ON v.id = l.vehicle_id
       WHERE l.driver_id = $1 AND l.archived_at IS NULL
       ORDER BY l.client_occurred_at DESC
       LIMIT 40`,
      [user.id]
    ),
    query(
      `SELECT
         f.id,
         v.registration_number AS vehicle_registration,
         f.litres_normalized::text,
         f.total_cost::text,
         f.fuel_station,
         f.approval_status,
         f.review_note,
         f.client_occurred_at::text
       FROM public.fuel_entries f
       JOIN public.vehicles v ON v.id = f.vehicle_id
       WHERE f.driver_id = $1 AND f.archived_at IS NULL
       ORDER BY f.client_occurred_at DESC
       LIMIT 30`,
      [user.id]
    ),
    query(
      `SELECT
         m.id,
         v.registration_number AS vehicle_registration,
         m.work_type,
         m.description,
         m.cost::text,
         m.approval_status,
         m.review_note,
         m.client_occurred_at::text
       FROM public.maintenance_entries m
       JOIN public.vehicles v ON v.id = m.vehicle_id
       WHERE m.reported_by_driver_id = $1 AND m.archived_at IS NULL
       ORDER BY m.client_occurred_at DESC
       LIMIT 30`,
      [user.id]
    ),
    query(
      `SELECT
         id,
         alert_type,
         title,
         message,
         due_date::text,
         is_read,
         created_at::text
       FROM public.alerts
       WHERE target_user_id = $1
       ORDER BY is_read ASC, created_at DESC
       LIMIT 50`,
      [user.id]
    ),
  ]);

  return NextResponse.json({
    shifts: shiftsRes.rows,
    shift_logs: logsRes.rows,
    fuel_entries: fuelRes.rows,
    expenses: expensesRes.rows,
    alerts: alertsRes.rows,
  });
}
