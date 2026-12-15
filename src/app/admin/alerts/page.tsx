import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";
import { AlertsManager, type AdminAlertItem } from "./alerts-manager";

export const dynamic = "force-dynamic";

export default async function AdminAlertsPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  const canManage = ADMIN_MANAGER_ROLES.includes(user.role);

  const scopeParams: unknown[] = [];
  let scopeSql = "";
  if (user.role === "department_head") {
    scopeParams.push(user.department_id ?? "00000000-0000-0000-0000-000000000000");
    scopeSql = "WHERE department_id = $1";
  }

  const { rows } = await query<AdminAlertItem>(
    `SELECT id, alert_type, title, message, entity_type, entity_id, due_date::text, is_read, created_at::text
     FROM public.alerts
     ${scopeSql}
     ORDER BY is_read ASC, created_at DESC
     LIMIT 100`,
    scopeParams
  );

  return <AlertsManager initialAlerts={rows} canManage={canManage} />;
}
