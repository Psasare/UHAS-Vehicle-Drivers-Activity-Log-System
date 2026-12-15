import Link from "next/link";
import { redirect } from "next/navigation";
import { ADMIN_MANAGER_ROLES, ADMIN_VIEW_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { getCachedFleetUser } from "@/lib/auth/session-cache";
import { query } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { AdminNav } from "@/components/admin-nav";
import { AccountMenu } from "@/components/account-menu";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedFleetUser();
  if (!user) {
    redirect("/auth/sign-in");
  }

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
  const deptId = user.department_id ?? "00000000-0000-0000-0000-000000000000";
  const deptFilterSnapshot = isDeptScoped ? "AND department_id_snapshot = $1" : "";
  const deptFilterAlert = isDeptScoped ? "AND (department_id = $1 OR target_user_id = $2)" : "";
  const deptFilterAnomaly = isDeptScoped ? "AND v.assigned_department_id = $1" : "";

  // Single consolidated DB round-trip for all live sidebar badges
  const badgeRes = await query<{
    open_shifts: string;
    pending_fuel: string;
    pending_maintenance: string;
    open_anomalies: string;
    unread_alerts: string;
  }>(
    `SELECT
       (SELECT COUNT(*)::text FROM public.daily_shifts WHERE status = 'open' AND archived_at IS NULL ${deptFilterSnapshot}) AS open_shifts,
       (SELECT COUNT(*)::text FROM public.fuel_entries WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${deptFilterSnapshot}) AS pending_fuel,
       (SELECT COUNT(*)::text FROM public.maintenance_entries WHERE approval_status IN ('submitted', 'needs_correction') AND archived_at IS NULL ${deptFilterSnapshot}) AS pending_maintenance,
       (SELECT COUNT(*)::text FROM public.anomaly_flags af JOIN public.vehicles v ON v.id = af.vehicle_id WHERE af.status = 'open' ${deptFilterAnomaly}) AS open_anomalies,
       (SELECT COUNT(*)::text FROM public.alerts WHERE is_read = FALSE ${deptFilterAlert}) AS unread_alerts`,
    isDeptScoped ? [deptId, user.id] : []
  );

  const row = badgeRes.rows[0];
  const badges = {
    openShifts: Number(row?.open_shifts ?? 0),
    pendingFuel: Number(row?.pending_fuel ?? 0),
    pendingMaintenance: Number(row?.pending_maintenance ?? 0),
    openAnomalies: Number(row?.open_anomalies ?? 0),
    unreadAlerts: Number(row?.unread_alerts ?? 0),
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

      <main className="admin-shell">
        <div className="admin-shell-body">
          <AdminNav
            canAudit={canAudit}
            canManageUsers={canManageUsers}
            badges={badges}
            userName={user.full_name}
          />
          <div className="admin-shell-content">{children}</div>
        </div>
      </main>
    </>
  );
}
