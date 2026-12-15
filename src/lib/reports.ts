import { query, type FleetUserRow } from "@/lib/db";

export interface ReportFilters {
  from?: string | null; // YYYY-MM-DD
  to?: string | null; // YYYY-MM-DD
  departmentId?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
}

export interface FleetReportData {
  filters: {
    from: string;
    to: string;
    department_id: string | null;
    vehicle_id: string | null;
    driver_id: string | null;
    scoped_by_role: string;
  };
  summary: {
    total_trips: number;
    total_distance_km: number;
    approved_fuel_litres: number;
    approved_fuel_cost: number;
    avg_km_per_litre: number | null;
    approved_maintenance_cost: number;
    approved_daily_expenses_cost: number;
    approved_workshop_maintenance_cost: number;
    open_anomalies: number;
    unread_alerts: number;
  };
  by_department: Array<{
    department_id: string;
    department_name: string;
    trips_count: number;
    distance_km: number;
    fuel_litres: number;
    fuel_cost: number;
    maintenance_cost: number;
  }>;
  by_vehicle: Array<{
    vehicle_id: string;
    registration_number: string;
    make_model: string;
    trips_count: number;
    distance_km: number;
    fuel_litres: number;
    fuel_cost: number;
    avg_km_per_litre: number | null;
    maintenance_cost: number;
  }>;
  by_driver: Array<{
    driver_id: string;
    driver_name: string;
    trips_count: number;
    distance_km: number;
    fuel_cost: number;
  }>;
}

function defaultDateRange(from?: string | null, to?: string | null): { from: string; to: string } {
  const now = new Date();
  const toDate = to || now.toISOString().slice(0, 10);
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const fromDate = from || startOfMonth;
  return { from: fromDate, to: toDate };
}

/**
 * Generates a strictly role-scoped fleet management report.
 * Department Heads are locked to their own department_id_snapshot; Drivers are locked to themselves.
 */
export async function getScopedFleetReport(user: FleetUserRow, rawFilters: ReportFilters): Promise<FleetReportData> {
  const { from, to } = defaultDateRange(rawFilters.from, rawFilters.to);
  const fromTs = `${from}T00:00:00.000Z`;
  const toTs = `${to}T23:59:59.999Z`;

  // Enforce backend row-level scoping regardless of query string
  const effectiveDepartmentId =
    user.role === "department_head"
      ? user.department_id ?? "00000000-0000-0000-0000-000000000000"
      : rawFilters.departmentId ?? null;
  const effectiveDriverId = user.role === "driver" ? user.id : rawFilters.driverId ?? null;
  const effectiveVehicleId = rawFilters.vehicleId ?? null;

  const baseParams = [fromTs, toTs, effectiveDepartmentId, effectiveVehicleId, effectiveDriverId];

  const [tripAgg, fuelAgg, maintAgg, anomAgg, alertAgg, byDeptRes, byVehRes, byDriverRes] = await Promise.all([
    query<{ total_trips: string; total_distance_km: string }>(
      `SELECT
         COUNT(*)::text AS total_trips,
         COALESCE(SUM(official_distance_km), 0)::text AS total_distance_km
       FROM public.trips
       WHERE archived_at IS NULL
         AND status = 'completed'
         AND client_started_at >= $1::timestamptz
         AND client_started_at <= $2::timestamptz
         AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
         AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
         AND ($5::uuid IS NULL OR driver_id = $5::uuid)`,
      baseParams
    ),
    query<{ litres: string; cost: string; avg_km_l: string | null }>(
      `SELECT
         COALESCE(SUM(litres_normalized), 0)::text AS litres,
         COALESCE(SUM(total_cost), 0)::text AS cost,
         ROUND(AVG(computed_km_per_litre), 2)::text AS avg_km_l
       FROM public.fuel_entries
       WHERE archived_at IS NULL
         AND approval_status = 'approved'
         AND client_occurred_at >= $1::timestamptz
         AND client_occurred_at <= $2::timestamptz
         AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
         AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
         AND ($5::uuid IS NULL OR driver_id = $5::uuid)`,
      baseParams
    ),
    query<{ cost: string; daily_cost: string; workshop_cost: string }>(
      `SELECT
         COALESCE(SUM(cost), 0)::text AS cost,
         COALESCE(SUM(CASE WHEN work_type IN ('car_wash', 'tolls_parking', 'lubricants_fluids', 'spare_parts', 'daily_expense') THEN cost ELSE 0 END), 0)::text AS daily_cost,
         COALESCE(SUM(CASE WHEN work_type NOT IN ('car_wash', 'tolls_parking', 'lubricants_fluids', 'spare_parts', 'daily_expense') THEN cost ELSE 0 END), 0)::text AS workshop_cost
       FROM public.maintenance_entries
       WHERE archived_at IS NULL
         AND approval_status = 'approved'
         AND client_occurred_at >= $1::timestamptz
         AND client_occurred_at <= $2::timestamptz
         AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
         AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
         AND ($5::uuid IS NULL OR reported_by_driver_id = $5::uuid)`,
      baseParams
    ),
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.anomaly_flags a
       JOIN public.vehicles v ON v.id = a.vehicle_id
       WHERE a.status = 'open'
         AND ($1::uuid IS NULL OR v.assigned_department_id = $1::uuid)
         AND ($2::uuid IS NULL OR a.vehicle_id = $2::uuid)
         AND ($3::uuid IS NULL OR a.driver_id = $3::uuid)`,
      [effectiveDepartmentId, effectiveVehicleId, effectiveDriverId]
    ),
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.alerts
       WHERE is_read = FALSE
         AND ($1::uuid IS NULL OR department_id = $1::uuid)`,
      [effectiveDepartmentId]
    ),
    query<{
      department_id: string;
      department_name: string;
      trips_count: string;
      distance_km: string;
      fuel_litres: string;
      fuel_cost: string;
      maintenance_cost: string;
    }>(
      `SELECT
         d.id AS department_id,
         d.name AS department_name,
         COALESCE(t.trips_count, 0)::text AS trips_count,
         COALESCE(t.distance_km, 0)::text AS distance_km,
         COALESCE(f.fuel_litres, 0)::text AS fuel_litres,
         COALESCE(f.fuel_cost, 0)::text AS fuel_cost,
         COALESCE(m.maint_cost, 0)::text AS maintenance_cost
       FROM public.departments d
       LEFT JOIN (
         SELECT department_id_snapshot AS dept_id, COUNT(*) AS trips_count, SUM(official_distance_km) AS distance_km
         FROM public.trips
         WHERE archived_at IS NULL AND status = 'completed'
           AND client_started_at >= $1::timestamptz AND client_started_at <= $2::timestamptz
           AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
           AND ($5::uuid IS NULL OR driver_id = $5::uuid)
         GROUP BY department_id_snapshot
       ) t ON t.dept_id = d.id
       LEFT JOIN (
         SELECT department_id_snapshot AS dept_id, SUM(litres_normalized) AS fuel_litres, SUM(total_cost) AS fuel_cost
         FROM public.fuel_entries
         WHERE archived_at IS NULL AND approval_status = 'approved'
           AND client_occurred_at >= $1::timestamptz AND client_occurred_at <= $2::timestamptz
           AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
           AND ($5::uuid IS NULL OR driver_id = $5::uuid)
         GROUP BY department_id_snapshot
       ) f ON f.dept_id = d.id
       LEFT JOIN (
         SELECT department_id_snapshot AS dept_id, SUM(cost) AS maint_cost
         FROM public.maintenance_entries
         WHERE archived_at IS NULL AND approval_status = 'approved'
           AND client_occurred_at >= $1::timestamptz AND client_occurred_at <= $2::timestamptz
           AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
           AND ($5::uuid IS NULL OR reported_by_driver_id = $5::uuid)
         GROUP BY department_id_snapshot
       ) m ON m.dept_id = d.id
       WHERE d.archived_at IS NULL
         AND ($3::uuid IS NULL OR d.id = $3::uuid)
       ORDER BY d.name ASC`,
      baseParams
    ),
    query<{
      vehicle_id: string;
      registration_number: string;
      make_model: string;
      trips_count: string;
      distance_km: string;
      fuel_litres: string;
      fuel_cost: string;
      avg_km_per_litre: string | null;
      maintenance_cost: string;
    }>(
      `SELECT
         v.id AS vehicle_id,
         v.registration_number,
         (v.make || ' ' || v.model) AS make_model,
         COALESCE(t.trips_count, 0)::text AS trips_count,
         COALESCE(t.distance_km, 0)::text AS distance_km,
         COALESCE(f.fuel_litres, 0)::text AS fuel_litres,
         COALESCE(f.fuel_cost, 0)::text AS fuel_cost,
         f.avg_km_l::text AS avg_km_per_litre,
         COALESCE(m.maint_cost, 0)::text AS maintenance_cost
       FROM public.vehicles v
       LEFT JOIN (
         SELECT vehicle_id, COUNT(*) AS trips_count, SUM(official_distance_km) AS distance_km
         FROM public.trips
         WHERE archived_at IS NULL AND status = 'completed'
           AND client_started_at >= $1::timestamptz AND client_started_at <= $2::timestamptz
           AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
           AND ($5::uuid IS NULL OR driver_id = $5::uuid)
         GROUP BY vehicle_id
       ) t ON t.vehicle_id = v.id
       LEFT JOIN (
         SELECT vehicle_id, SUM(litres_normalized) AS fuel_litres, SUM(total_cost) AS fuel_cost,
                ROUND(AVG(computed_km_per_litre), 2) AS avg_km_l
         FROM public.fuel_entries
         WHERE archived_at IS NULL AND approval_status = 'approved'
           AND client_occurred_at >= $1::timestamptz AND client_occurred_at <= $2::timestamptz
           AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
           AND ($5::uuid IS NULL OR driver_id = $5::uuid)
         GROUP BY vehicle_id
       ) f ON f.vehicle_id = v.id
       LEFT JOIN (
         SELECT vehicle_id, SUM(cost) AS maint_cost
         FROM public.maintenance_entries
         WHERE archived_at IS NULL AND approval_status = 'approved'
           AND client_occurred_at >= $1::timestamptz AND client_occurred_at <= $2::timestamptz
           AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
         GROUP BY vehicle_id
       ) m ON m.vehicle_id = v.id
       WHERE v.archived_at IS NULL
         AND ($3::uuid IS NULL OR v.assigned_department_id = $3::uuid)
         AND ($4::uuid IS NULL OR v.id = $4::uuid)
       ORDER BY v.registration_number ASC`,
      baseParams
    ),
    query<{
      driver_id: string;
      driver_name: string;
      trips_count: string;
      distance_km: string;
      fuel_cost: string;
    }>(
      `SELECT
         u.id AS driver_id,
         u.full_name AS driver_name,
         COALESCE(t.trips_count, 0)::text AS trips_count,
         COALESCE(t.distance_km, 0)::text AS distance_km,
         COALESCE(f.fuel_cost, 0)::text AS fuel_cost
       FROM public.users u
       LEFT JOIN (
         SELECT driver_id, COUNT(*) AS trips_count, SUM(official_distance_km) AS distance_km
         FROM public.trips
         WHERE archived_at IS NULL AND status = 'completed'
           AND client_started_at >= $1::timestamptz AND client_started_at <= $2::timestamptz
           AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
           AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
         GROUP BY driver_id
       ) t ON t.driver_id = u.id
       LEFT JOIN (
         SELECT driver_id, SUM(total_cost) AS fuel_cost
         FROM public.fuel_entries
         WHERE archived_at IS NULL AND approval_status = 'approved'
           AND client_occurred_at >= $1::timestamptz AND client_occurred_at <= $2::timestamptz
           AND ($3::uuid IS NULL OR department_id_snapshot = $3::uuid)
           AND ($4::uuid IS NULL OR vehicle_id = $4::uuid)
         GROUP BY driver_id
       ) f ON f.driver_id = u.id
       WHERE u.archived_at IS NULL
         AND u.role = 'driver'
         AND ($3::uuid IS NULL OR u.department_id = $3::uuid)
         AND ($5::uuid IS NULL OR u.id = $5::uuid)
       ORDER BY u.full_name ASC`,
      baseParams
    ),
  ]);

  return {
    filters: {
      from,
      to,
      department_id: effectiveDepartmentId,
      vehicle_id: effectiveVehicleId,
      driver_id: effectiveDriverId,
      scoped_by_role: user.role,
    },
    summary: {
      total_trips: Number(tripAgg.rows[0]?.total_trips ?? 0),
      total_distance_km: Number(Number(tripAgg.rows[0]?.total_distance_km ?? 0).toFixed(2)),
      approved_fuel_litres: Number(Number(fuelAgg.rows[0]?.litres ?? 0).toFixed(2)),
      approved_fuel_cost: Number(Number(fuelAgg.rows[0]?.cost ?? 0).toFixed(2)),
      avg_km_per_litre: fuelAgg.rows[0]?.avg_km_l ? Number(fuelAgg.rows[0].avg_km_l) : null,
      approved_maintenance_cost: Number(Number(maintAgg.rows[0]?.cost ?? 0).toFixed(2)),
      approved_daily_expenses_cost: Number(Number(maintAgg.rows[0]?.daily_cost ?? 0).toFixed(2)),
      approved_workshop_maintenance_cost: Number(Number(maintAgg.rows[0]?.workshop_cost ?? 0).toFixed(2)),
      open_anomalies: Number(anomAgg.rows[0]?.count ?? 0),
      unread_alerts: Number(alertAgg.rows[0]?.count ?? 0),
    },
    by_department: byDeptRes.rows.map((r) => ({
      department_id: r.department_id,
      department_name: r.department_name,
      trips_count: Number(r.trips_count),
      distance_km: Number(Number(r.distance_km).toFixed(2)),
      fuel_litres: Number(Number(r.fuel_litres).toFixed(2)),
      fuel_cost: Number(Number(r.fuel_cost).toFixed(2)),
      maintenance_cost: Number(Number(r.maintenance_cost).toFixed(2)),
    })),
    by_vehicle: byVehRes.rows.map((r) => ({
      vehicle_id: r.vehicle_id,
      registration_number: r.registration_number,
      make_model: r.make_model,
      trips_count: Number(r.trips_count),
      distance_km: Number(Number(r.distance_km).toFixed(2)),
      fuel_litres: Number(Number(r.fuel_litres).toFixed(2)),
      fuel_cost: Number(Number(r.fuel_cost).toFixed(2)),
      avg_km_per_litre: r.avg_km_per_litre ? Number(r.avg_km_per_litre) : null,
      maintenance_cost: Number(Number(r.maintenance_cost).toFixed(2)),
    })),
    by_driver: byDriverRes.rows.map((r) => ({
      driver_id: r.driver_id,
      driver_name: r.driver_name,
      trips_count: Number(r.trips_count),
      distance_km: Number(Number(r.distance_km).toFixed(2)),
      fuel_cost: Number(Number(r.fuel_cost).toFixed(2)),
    })),
  };
}
