import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES, ADMIN_VIEW_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { query, syncFleetUser } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { AdminNav } from "@/components/admin-nav";
import { AccountMenu } from "@/components/account-menu";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  const user = await syncFleetUser(session.user);
  if (!ADMIN_VIEW_ROLES.includes(user.role)) {
    return (
      <>
        <BrandHeader href="/dashboard" subtitle="Fleet Administration" />
        <main className="container-narrow">
          <div className="card">
            <h1 style={{ marginTop: 0 }}>Access Restricted</h1>
            <p className="muted">
              Your account role (<code>{user.role}</code>) does not have Fleet Admin access.
            </p>
            <Link className="btn" href="/dashboard">
              Back to dashboard
            </Link>
          </div>
        </main>
      </>
    );
  }

  const canAudit = ["fleet_officer", "it_admin", "supervisory_admin", "management_auditor"].includes(user.role);
  const canManageUsers = ADMIN_MANAGER_ROLES.includes(user.role);

  const isDeptScoped = user.role === "department_head";
  const deptParam = isDeptScoped ? [user.department_id ?? "00000000-0000-0000-0000-000000000000"] : [];
  const deptFilterSnapshot = isDeptScoped ? "AND department_id_snapshot = $1" : "";
  const deptFilterAlert = isDeptScoped ? "AND (department_id = $1 OR target_user_id = $2)" : "";
  const deptFilterAnomaly = isDeptScoped
    ? "AND v.assigned_department_id = $1"
    : "";

  const [shiftCountRes, fuelCountRes, maintCountRes, anomCountRes, alertCountRes] = await Promise.all([
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.daily_shifts
       WHERE status = 'open' AND archived_at IS NULL ${deptFilterSnapshot}`,
      deptParam
    ),
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.fuel_entries
       WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${deptFilterSnapshot}`,
      deptParam
    ),
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.maintenance_entries
       WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${deptFilterSnapshot}`,
      deptParam
    ),
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.anomaly_flags af
       JOIN public.vehicles v ON v.id = af.vehicle_id
       WHERE af.status = 'open' ${deptFilterAnomaly}`,
      deptParam
    ),
    query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.alerts
       WHERE is_read = FALSE ${deptFilterAlert}`,
      isDeptScoped ? [deptParam[0], user.id] : []
    ),
  ]);

  const badges = {
    openShifts: Number(shiftCountRes.rows[0]?.count ?? 0),
    pendingFuel: Number(fuelCountRes.rows[0]?.count ?? 0),
    pendingMaintenance: Number(maintCountRes.rows[0]?.count ?? 0),
    openAnomalies: Number(anomCountRes.rows[0]?.count ?? 0),
    unreadAlerts: Number(alertCountRes.rows[0]?.count ?? 0),
  };

  return (
    <>
      <BrandHeader
        href="/admin"
        subtitle="Fleet Administration"
        rightSlot={
          <>
            <span className="badge">{formatRoleLabel(user.role)}</span>
            <AccountMenu label={user.full_name} role={user.role} />
          </>
        }
      />

      <main className="container">
        <div style={{ marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
            <div>
              <h1 style={{ margin: "0 0 4px", fontSize: "1.55rem", letterSpacing: "-0.03em" }}>
                Fleet administration
              </h1>
              <p className="muted" style={{ margin: 0 }}>
                Signed in as {user.full_name}
              </p>
            </div>
          </div>

          <AdminNav canAudit={canAudit} canManageUsers={canManageUsers} badges={badges} />
        </div>

        {children}
      </main>
    </>
  );
}
