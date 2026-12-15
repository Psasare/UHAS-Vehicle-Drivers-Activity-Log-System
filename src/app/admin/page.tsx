import Link from "next/link";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";

export const dynamic = "force-dynamic";

interface OverviewCounts {
  vehicles: string;
  drivers: string;
  drivers_without_login: string;
  departments: string;
  locations: string;
  open_shifts: string;
  active_trips: string;
  pending_fuel: string;
  pending_maintenance: string;
  open_anomalies: string;
  unread_alerts: string;
}

interface PendingApprovalRow {
  kind: "fuel" | "expense";
  id: string;
  vehicle_registration: string;
  actor_name: string | null;
  summary: string;
  amount: string;
  status: string;
  occurred_at: string;
}

interface ComplianceDueRow {
  entity_type: "vehicle" | "driver";
  entity_label: string;
  item_label: string;
  due_date: string;
  days_remaining: number;
  href: string;
}

interface RecentShiftRow {
  id: string;
  work_date: string;
  status: string;
  driver_name: string;
  vehicle_registration: string;
  department_name: string;
  opening_odometer_km: string;
  closing_odometer_km: string | null;
  has_checklist_problem: boolean;
  trip_count: string;
  client_checked_in_at: string;
}

export default async function AdminOverviewPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  const canManage = ADMIN_MANAGER_ROLES.includes(user.role);
  const isDeptScoped = user.role === "department_head";
  const deptId = user.department_id ?? "00000000-0000-0000-0000-000000000000";
  const scopedParams = isDeptScoped ? [deptId] : [];

  const vDept = isDeptScoped ? "AND assigned_department_id = $1" : "";
  const uDept = isDeptScoped ? "AND department_id = $1" : "";
  const snapDept = isDeptScoped ? "AND department_id_snapshot = $1" : "";
  const anomDept = isDeptScoped ? "AND v.assigned_department_id = $1" : "";
  const alertDept = isDeptScoped ? "AND (department_id = $1 OR target_user_id = $2)" : "";

  const [countsRes, pendingFuelRes, pendingMaintRes, vehicleCompRes, driverCompRes, recentShiftsRes] =
    await Promise.all([
      query<OverviewCounts>(
        `SELECT
           (SELECT COUNT(*)::text FROM public.vehicles WHERE archived_at IS NULL ${vDept}) AS vehicles,
           (SELECT COUNT(*)::text FROM public.users WHERE role = 'driver' AND archived_at IS NULL ${uDept}) AS drivers,
           (SELECT COUNT(*)::text FROM public.users WHERE role = 'driver' AND auth_user_id IS NULL AND archived_at IS NULL ${uDept}) AS drivers_without_login,
           (SELECT COUNT(*)::text FROM public.departments WHERE archived_at IS NULL) AS departments,
           (SELECT COUNT(*)::text FROM public.uhas_locations WHERE is_active = TRUE AND archived_at IS NULL) AS locations,
           (SELECT COUNT(*)::text FROM public.daily_shifts WHERE status = 'open' AND archived_at IS NULL ${snapDept}) AS open_shifts,
           (SELECT COUNT(*)::text FROM public.trips WHERE status = 'in_progress' AND archived_at IS NULL ${snapDept}) AS active_trips,
           (SELECT COUNT(*)::text FROM public.fuel_entries WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${snapDept}) AS pending_fuel,
           (SELECT COUNT(*)::text FROM public.maintenance_entries WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${snapDept}) AS pending_maintenance,
           (SELECT COUNT(*)::text FROM public.anomaly_flags af JOIN public.vehicles v ON v.id = af.vehicle_id WHERE af.status = 'open' ${anomDept}) AS open_anomalies,
           (SELECT COUNT(*)::text FROM public.alerts WHERE is_read = FALSE ${alertDept}) AS unread_alerts`,
        isDeptScoped ? [deptId, user.id] : []
      ),
      query<PendingApprovalRow>(
        `SELECT
           'fuel'::text AS kind,
           f.id,
           v.registration_number AS vehicle_registration,
           u.full_name AS actor_name,
           (f.litres_normalized::text || ' L at ' || f.fuel_station) AS summary,
           f.total_cost::text AS amount,
           f.approval_status AS status,
           f.client_occurred_at::text AS occurred_at
         FROM public.fuel_entries f
         JOIN public.vehicles v ON v.id = f.vehicle_id
         JOIN public.users u ON u.id = f.driver_id
         WHERE f.archived_at IS NULL
           AND f.approval_status IN ('submitted', 'needs_correction')
           ${isDeptScoped ? "AND f.department_id_snapshot = $1" : ""}
         ORDER BY f.client_occurred_at DESC
         LIMIT 5`,
        scopedParams
      ),
      query<PendingApprovalRow>(
        `SELECT
           'expense'::text AS kind,
           m.id,
           v.registration_number AS vehicle_registration,
           u.full_name AS actor_name,
           (REPLACE(m.work_type, '_', ' ') || ': ' || LEFT(m.description, 60)) AS summary,
           m.cost::text AS amount,
           m.approval_status AS status,
           m.client_occurred_at::text AS occurred_at
         FROM public.maintenance_entries m
         JOIN public.vehicles v ON v.id = m.vehicle_id
         LEFT JOIN public.users u ON u.id = m.reported_by_driver_id
         WHERE m.archived_at IS NULL
           AND m.approval_status IN ('submitted', 'needs_correction')
           ${isDeptScoped ? "AND m.department_id_snapshot = $1" : ""}
         ORDER BY m.client_occurred_at DESC
         LIMIT 5`,
        scopedParams
      ),
      query<{
        registration_number: string;
        insurance_expiry_date: string | null;
        roadworthiness_expiry_date: string | null;
        next_service_due_date: string | null;
      }>(
        `SELECT
           registration_number,
           insurance_expiry_date::text,
           roadworthiness_expiry_date::text,
           next_service_due_date::text
         FROM public.vehicles
         WHERE archived_at IS NULL
           ${vDept}
           AND (
             (insurance_expiry_date IS NOT NULL AND insurance_expiry_date <= CURRENT_DATE + INTERVAL '30 days')
             OR (roadworthiness_expiry_date IS NOT NULL AND roadworthiness_expiry_date <= CURRENT_DATE + INTERVAL '30 days')
             OR (next_service_due_date IS NOT NULL AND next_service_due_date <= CURRENT_DATE + INTERVAL '30 days')
           )
         ORDER BY LEAST(
           COALESCE(insurance_expiry_date, DATE '9999-12-31'),
           COALESCE(roadworthiness_expiry_date, DATE '9999-12-31'),
           COALESCE(next_service_due_date, DATE '9999-12-31')
         ) ASC
         LIMIT 10`,
        scopedParams
      ),
      query<{ full_name: string; license_number: string; license_expiry_date: string }>(
        `SELECT u.full_name, dp.license_number, dp.license_expiry_date::text
         FROM public.driver_profiles dp
         JOIN public.users u ON u.id = dp.user_id
         WHERE u.archived_at IS NULL
           ${isDeptScoped ? "AND u.department_id = $1" : ""}
           AND dp.license_expiry_date <= CURRENT_DATE + INTERVAL '30 days'
         ORDER BY dp.license_expiry_date ASC
         LIMIT 6`,
        scopedParams
      ),
      query<RecentShiftRow>(
        `SELECT
           s.id,
           s.work_date::text,
           s.status,
           u.full_name AS driver_name,
           v.registration_number AS vehicle_registration,
           d.name AS department_name,
           s.opening_odometer_km::text,
           s.closing_odometer_km::text,
           s.has_checklist_problem,
           (SELECT COUNT(*)::text FROM public.trips t WHERE t.shift_id = s.id AND t.archived_at IS NULL) AS trip_count,
           s.client_checked_in_at::text
         FROM public.daily_shifts s
         JOIN public.users u ON u.id = s.driver_id
         JOIN public.vehicles v ON v.id = s.vehicle_id
         JOIN public.departments d ON d.id = s.department_id_snapshot
         WHERE s.archived_at IS NULL
           ${isDeptScoped ? "AND s.department_id_snapshot = $1" : ""}
         ORDER BY s.client_checked_in_at DESC
         LIMIT 6`,
        scopedParams
      ),
    ]);

  const c = countsRes.rows[0];
  const pendingApprovals = [...pendingFuelRes.rows, ...pendingMaintRes.rows]
    .sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime())
    .slice(0, 8);

  const todayMs = new Date().setHours(0, 0, 0, 0);
  const daysUntil = (dateStr: string) =>
    Math.ceil((new Date(`${dateStr}T00:00:00`).getTime() - todayMs) / (1000 * 60 * 60 * 24));

  const complianceItems: ComplianceDueRow[] = [];
  for (const v of vehicleCompRes.rows) {
    if (v.insurance_expiry_date) {
      const d = daysUntil(v.insurance_expiry_date);
      if (d <= 30) {
        complianceItems.push({
          entity_type: "vehicle",
          entity_label: v.registration_number,
          item_label: "Insurance expiry",
          due_date: v.insurance_expiry_date,
          days_remaining: d,
          href: "/admin/vehicles",
        });
      }
    }
    if (v.roadworthiness_expiry_date) {
      const d = daysUntil(v.roadworthiness_expiry_date);
      if (d <= 30) {
        complianceItems.push({
          entity_type: "vehicle",
          entity_label: v.registration_number,
          item_label: "Roadworthiness expiry",
          due_date: v.roadworthiness_expiry_date,
          days_remaining: d,
          href: "/admin/vehicles",
        });
      }
    }
    if (v.next_service_due_date) {
      const d = daysUntil(v.next_service_due_date);
      if (d <= 30) {
        complianceItems.push({
          entity_type: "vehicle",
          entity_label: v.registration_number,
          item_label: "Scheduled service",
          due_date: v.next_service_due_date,
          days_remaining: d,
          href: "/admin/vehicles",
        });
      }
    }
  }
  for (const drv of driverCompRes.rows) {
    complianceItems.push({
      entity_type: "driver",
      entity_label: drv.full_name,
      item_label: `License ${drv.license_number}`,
      due_date: drv.license_expiry_date,
      days_remaining: daysUntil(drv.license_expiry_date),
      href: "/admin/drivers",
    });
  }
  complianceItems.sort((a, b) => a.days_remaining - b.days_remaining);

  const driversWithoutLogin = Number(c.drivers_without_login);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {canManage && driversWithoutLogin > 0 && (
        <div className="alert-banner">
          <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
            <div>
              <strong>
                {driversWithoutLogin} driver {driversWithoutLogin === 1 ? "profile has" : "profiles have"} no sign-in
                account yet.
              </strong>{" "}
              Provision login credentials so they can check in and log daily activities.
            </div>
            <Link className="btn btn-secondary" href="/admin/drivers" style={{ whiteSpace: "nowrap" }}>
              Review drivers
            </Link>
          </div>
        </div>
      )}

      <section className="grid" aria-label="Live operations queue">
        <Link href="/admin/activities" className="card overview-kpi-link">
          <div className="muted">Open shifts today</div>
          <div className="stat-value num">{c.open_shifts}</div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            {c.active_trips} trip{Number(c.active_trips) === 1 ? "" : "s"} in progress
          </div>
        </Link>

        <Link href="/admin/fuel" className="card overview-kpi-link">
          <div className="muted">Pending fuel approvals</div>
          <div className="stat-value num">{c.pending_fuel}</div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            Review submitted receipts
          </div>
        </Link>

        <Link href="/admin/maintenance" className="card overview-kpi-link">
          <div className="muted">Pending expenses &amp; repairs</div>
          <div className="stat-value num">{c.pending_maintenance}</div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            Daily car expenses &amp; workshop logs
          </div>
        </Link>

        <Link href="/admin/anomalies" className="card overview-kpi-link">
          <div className="muted">Open anomalies</div>
          <div className="stat-value num">{c.open_anomalies}</div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            Efficiency, GPS &amp; odometer flags
          </div>
        </Link>

        <Link href="/admin/alerts" className="card overview-kpi-link">
          <div className="muted">Unread alerts</div>
          <div className="stat-value num">{c.unread_alerts}</div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            Compliance &amp; safety notices
          </div>
        </Link>

        <Link href="/admin/vehicles" className="card overview-kpi-link">
          <div className="muted">Fleet inventory</div>
          <div className="stat-value num">{c.vehicles}</div>
          <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            {c.drivers} drivers &middot; {c.departments} units &middot; {c.locations} map pins
          </div>
        </Link>
      </section>

      <section className="feature-band" style={{ marginTop: 0 }}>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Approvals awaiting review ({pendingApprovals.length})</h2>
            <div className="row" style={{ gap: 6 }}>
              <Link className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.78rem" }} href="/admin/fuel">
                Fuel
              </Link>
              <Link
                className="btn btn-secondary"
                style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                href="/admin/maintenance"
              >
                Expenses
              </Link>
            </div>
          </div>

          {pendingApprovals.length === 0 ? (
            <p className="muted" style={{ marginBottom: 0 }}>
              All submitted fuel entries and daily vehicle expenses have been reviewed.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type &amp; Vehicle</th>
                    <th>Details</th>
                    <th>Cost</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingApprovals.map((item) => (
                    <tr key={`${item.kind}-${item.id}`}>
                      <td>
                        <Link
                          href={item.kind === "fuel" ? "/admin/fuel" : "/admin/maintenance"}
                          style={{ fontWeight: 700 }}
                        >
                          {item.vehicle_registration}
                        </Link>
                        <div className="muted" style={{ fontSize: "0.76rem" }}>
                          {item.kind === "fuel" ? "Fuel" : "Expense"} &middot; {item.actor_name || "Admin"}
                        </div>
                      </td>
                      <td style={{ fontSize: "0.84rem" }}>{item.summary}</td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        GHS {Number(item.amount).toFixed(2)}
                      </td>
                      <td>
                        <span className={item.status === "submitted" ? "badge badge-muted" : "badge badge-warn"}>
                          {item.status.replaceAll("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Compliance &amp; service due (30 days)</h2>
            <Link className="btn btn-secondary" style={{ padding: "5px 10px", fontSize: "0.78rem" }} href="/admin/alerts">
              Alert Center
            </Link>
          </div>

          {complianceItems.length === 0 ? (
            <p className="muted" style={{ marginBottom: 0 }}>
              No vehicle insurance, roadworthiness, scheduled service, or driver licenses are expiring within the next
              30 days.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Asset / Driver</th>
                    <th>Item</th>
                    <th>Due Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {complianceItems.slice(0, 8).map((item, idx) => (
                    <tr key={`${item.entity_label}-${item.item_label}-${idx}`}>
                      <td>
                        <Link href={item.href} style={{ fontWeight: 700 }}>
                          {item.entity_label}
                        </Link>
                      </td>
                      <td style={{ fontSize: "0.84rem" }}>{item.item_label}</td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        {item.due_date}
                      </td>
                      <td>
                        <span
                          className={item.days_remaining < 0 ? "badge badge-danger" : "badge badge-warn"}
                          style={{ whiteSpace: "nowrap" }}
                        >
                          {item.days_remaining < 0
                            ? `${Math.abs(item.days_remaining)}d overdue`
                            : item.days_remaining === 0
                              ? "Due today"
                              : `${item.days_remaining}d left`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Recent daily shift activity</h2>
          <Link className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.82rem" }} href="/admin/activities">
            View all daily activities
          </Link>
        </div>

        {recentShiftsRes.rows.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No driver shifts recorded yet. Once drivers check in on their assigned vehicles, their daily shifts,
            pre-trip checks, and trips will appear here.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Driver &amp; Unit</th>
                  <th>Vehicle</th>
                  <th>Pre-Trip Check</th>
                  <th>Odometer / Trips</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentShiftsRes.rows.map((s) => (
                  <tr key={s.id}>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>
                      {s.work_date}
                    </td>
                    <td>
                      <strong>{s.driver_name}</strong>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        {s.department_name}
                      </div>
                    </td>
                    <td>
                      <strong>{s.vehicle_registration}</strong>
                    </td>
                    <td>
                      {s.has_checklist_problem ? (
                        <span className="badge badge-danger">Fault flagged</span>
                      ) : (
                        <span className="badge">Clear</span>
                      )}
                    </td>
                    <td className="num" style={{ fontSize: "0.84rem" }}>
                      {s.opening_odometer_km}
                      {s.closing_odometer_km ? ` -> ${s.closing_odometer_km} km` : " km (open)"}
                      <div className="muted" style={{ fontSize: "0.76rem" }}>
                        {s.trip_count} trip{Number(s.trip_count) === 1 ? "" : "s"}
                      </div>
                    </td>
                    <td>
                      <span
                        className={
                          s.status === "closed"
                            ? "badge"
                            : s.status === "open"
                              ? "badge badge-warn"
                              : "badge badge-danger"
                        }
                      >
                        {s.status.replaceAll("_", " ")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
