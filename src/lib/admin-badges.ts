import { query, type FleetUserRow } from "@/lib/db";
import type { AdminNavBadges } from "@/components/admin-nav";

export function getWorkspaceLabelForRole(role: FleetUserRow["role"]): string {
  switch (role) {
    case "fleet_officer":
      return "Fleet Operations";
    case "department_head":
      return "Department Oversight";
    case "management_auditor":
      return "Management Audit";
    case "supervisory_admin":
    case "it_admin":
      return "Fleet Administration";
    default:
      return "Driver Workspace";
  }
}

export async function getAdminNavBadges(user: FleetUserRow): Promise<AdminNavBadges> {
  const isDeptScoped = user.role === "department_head";
  const deptId = user.department_id ?? "00000000-0000-0000-0000-000000000000";
  const deptFilterSnapshot = isDeptScoped ? "AND department_id_snapshot = $1" : "";
  const deptFilterAlert = isDeptScoped ? "AND (department_id = $1 OR target_user_id = $2)" : "";
  const deptFilterAnomaly = isDeptScoped ? "AND v.assigned_department_id = $1" : "";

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
  return {
    openShifts: Number(row?.open_shifts ?? 0),
    pendingFuel: Number(row?.pending_fuel ?? 0),
    pendingMaintenance: Number(row?.pending_maintenance ?? 0),
    openAnomalies: Number(row?.open_anomalies ?? 0),
    unreadAlerts: Number(row?.unread_alerts ?? 0),
  };
}
