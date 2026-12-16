import Link from "next/link";
import { redirect } from "next/navigation";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { getCachedFleetUser, getCachedSession } from "@/lib/auth/session-cache";
import { getAdminNavBadges, getWorkspaceLabelForRole } from "@/lib/admin-badges";
import { query } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { AccountMenu } from "@/components/account-menu";
import { AdminNav } from "@/components/admin-nav";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [session, fleetUser] = await Promise.all([getCachedSession(), getCachedFleetUser()]);
  if (!session?.user || !fleetUser) {
    redirect("/auth/sign-in");
  }

  if (fleetUser.role === "driver") {
    redirect("/driver");
  }

  const isDeptScoped = fleetUser.role === "department_head";
  const deptId = fleetUser.department_id ?? "00000000-0000-0000-0000-000000000000";
  const vDept = isDeptScoped ? "AND assigned_department_id = $1" : "";
  const uDept = isDeptScoped ? "AND department_id = $1" : "";
  const snapDept = isDeptScoped ? "AND department_id_snapshot = $1" : "";
  const anomDept = isDeptScoped ? "AND v.assigned_department_id = $1" : "";
  const alertDept = isDeptScoped ? "AND (department_id = $1 OR target_user_id = $2)" : "";

  const [badges, countsRes, locationsRes, departmentsRes] = await Promise.all([
    getAdminNavBadges(fleetUser),
    query<{
      vehicles: string;
      drivers: string;
      shifts: string;
      trips: string;
      fuel_entries: string;
      pending_approvals: string;
      open_anomalies: string;
      unread_alerts: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM public.vehicles WHERE archived_at IS NULL ${vDept}) AS vehicles,
         (SELECT COUNT(*)::text FROM public.users WHERE role = 'driver' AND archived_at IS NULL ${uDept}) AS drivers,
         (SELECT COUNT(*)::text FROM public.daily_shifts WHERE archived_at IS NULL ${snapDept}) AS shifts,
         (SELECT COUNT(*)::text FROM public.trips WHERE archived_at IS NULL ${snapDept}) AS trips,
         (SELECT COUNT(*)::text FROM public.fuel_entries WHERE archived_at IS NULL ${snapDept}) AS fuel_entries,
         (
           (SELECT COUNT(*) FROM public.fuel_entries WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${snapDept})
           + (SELECT COUNT(*) FROM public.maintenance_entries WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${snapDept})
         )::text AS pending_approvals,
         (SELECT COUNT(*)::text FROM public.anomaly_flags af JOIN public.vehicles v ON v.id = af.vehicle_id WHERE af.status = 'open' ${anomDept}) AS open_anomalies,
         (SELECT COUNT(*)::text FROM public.alerts WHERE is_read = FALSE ${alertDept}) AS unread_alerts`,
      isDeptScoped ? [deptId, fleetUser.id] : []
    ),
    query<{ id: string; name: string; category: string }>(
      `SELECT id, name, category
       FROM public.uhas_locations
       WHERE is_active = TRUE AND archived_at IS NULL
       ORDER BY name ASC`
    ),
    query<{ id: string; name: string; org_type: string; code: string | null }>(
      `SELECT id, name, org_type, code
       FROM public.departments
       WHERE archived_at IS NULL
       ORDER BY name ASC`
    ),
  ]);

  const counts = countsRes.rows[0];
  const roleLabel = formatRoleLabel(fleetUser.role);
  const workspaceTitle = getWorkspaceLabelForRole(fleetUser.role);
  const canAudit = ["fleet_officer", "it_admin", "supervisory_admin", "management_auditor"].includes(fleetUser.role);
  const canManageUsers = ADMIN_MANAGER_ROLES.includes(fleetUser.role);

  return (
    <>
      <BrandHeader
        href="/dashboard"
        subtitle={workspaceTitle}
        rightSlot={
          <>
            <span className="badge">{roleLabel}</span>
            <AccountMenu label={fleetUser.full_name} role={fleetUser.role} />
          </>
        }
      />

      <main className="admin-shell">
        <div className="admin-shell-body">
          <AdminNav
            canAudit={canAudit}
            canManageUsers={canManageUsers}
            badges={badges}
            userName={fleetUser.full_name}
            workspaceTitle={workspaceTitle}
          />

          <div className="admin-shell-content">
            <section className="instrument-card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
                <div>
                  <span className="badge badge-dark">{roleLabel}</span>
                  <h1 style={{ margin: "12px 0 6px", fontSize: "clamp(1.5rem, 3vw, 2rem)", letterSpacing: "-0.03em" }}>
                    Welcome, {fleetUser.full_name}
                  </h1>
                  <p className="muted" style={{ margin: 0 }}>
                    {session.user.email}
                  </p>
                </div>

                <div className="row">
                  <Link className="btn btn-hero-gold" href="/admin">
                    Open Fleet Overview
                  </Link>
                  {canManageUsers && (
                    <Link className="btn btn-hero-ghost" href="/admin/users">
                      Assign accounts
                    </Link>
                  )}
                  <Link className="btn btn-hero-ghost" href="/admin/activities">
                    Daily activities
                  </Link>
                  <Link className="btn btn-hero-ghost" href="/admin/tracking">
                    Map tracking
                  </Link>
                  <Link className="btn btn-hero-ghost" href="/admin/reports">
                    View reports
                  </Link>
                </div>
              </div>
            </section>

            <section className="grid" aria-label="Fleet metrics">
              <div className="card">
                <div className="muted">Vehicles</div>
                <div className="stat-value num">{counts.vehicles}</div>
              </div>
              <div className="card">
                <div className="muted">Drivers</div>
                <div className="stat-value num">{counts.drivers}</div>
              </div>
              <div className="card">
                <div className="muted">Daily shifts</div>
                <div className="stat-value num">{counts.shifts}</div>
              </div>
              <div className="card">
                <div className="muted">Trips logged</div>
                <div className="stat-value num">{counts.trips}</div>
              </div>
              <div className="card">
                <div className="muted">Fuel entries</div>
                <div className="stat-value num">{counts.fuel_entries}</div>
              </div>
              <div className="card">
                <div className="muted">Pending approvals</div>
                <div className="stat-value num">{counts.pending_approvals}</div>
              </div>
              <div className="card">
                <div className="muted">Open anomalies</div>
                <div className="stat-value num">{counts.open_anomalies}</div>
              </div>
              <div className="card">
                <div className="muted">Unread alerts</div>
                <div className="stat-value num">{counts.unread_alerts}</div>
              </div>
            </section>

            <section className="feature-band" style={{ marginTop: 18 }}>
              <div className="card" style={{ marginBottom: 0 }}>
                <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
                  <h2 style={{ margin: 0 }}>Campus &amp; duty points ({locationsRes.rows.length})</h2>
                  <Link
                    className="btn btn-secondary"
                    style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                    href="/admin/locations"
                  >
                    Manage on map
                  </Link>
                </div>
                {locationsRes.rows.length === 0 ? (
                  <p className="muted" style={{ marginBottom: 0 }}>
                    No campus points configured yet. An IT Admin can pin UHAS campus gates, schools, hospitals, and duty
                    stops on Google Maps.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Location</th>
                          <th>Category</th>
                        </tr>
                      </thead>
                      <tbody>
                        {locationsRes.rows.map((loc) => (
                          <tr key={loc.id}>
                            <td>
                              <strong>{loc.name}</strong>
                            </td>
                            <td>
                              <span className="badge badge-muted">{loc.category.replaceAll("_", " ")}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card" style={{ marginBottom: 0 }}>
                <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
                  <h2 style={{ margin: 0 }}>Departments and units ({departmentsRes.rows.length})</h2>
                  <Link
                    className="btn btn-secondary"
                    style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                    href="/admin/departments"
                  >
                    Manage units
                  </Link>
                </div>
                {departmentsRes.rows.length === 0 ? (
                  <p className="muted" style={{ marginBottom: 0 }}>
                    No departments or units configured yet. An IT Admin can add UHAS schools, directorates, institutes,
                    and units.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Unit</th>
                          <th>Type</th>
                          <th>Code</th>
                        </tr>
                      </thead>
                      <tbody>
                        {departmentsRes.rows.map((dept) => (
                          <tr key={dept.id}>
                            <td>
                              <strong>{dept.name}</strong>
                            </td>
                            <td>{dept.org_type}</td>
                            <td>{dept.code ? <code>{dept.code}</code> : <span className="muted">-</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
