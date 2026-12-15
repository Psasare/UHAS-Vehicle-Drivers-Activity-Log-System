import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";
import { DepartmentsManager, type DepartmentItem } from "./departments-manager";

export const dynamic = "force-dynamic";

export default async function AdminDepartmentsPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  const canManage = ADMIN_MANAGER_ROLES.includes(user.role);

  const { rows } = await query<DepartmentItem>(
    `SELECT
       d.id,
       d.name,
       d.org_type,
       d.code,
       (SELECT COUNT(*)::int FROM public.users u WHERE u.department_id = d.id AND u.role = 'driver' AND u.archived_at IS NULL) AS drivers_count,
       (SELECT COUNT(*)::int FROM public.users u WHERE u.department_id = d.id AND u.archived_at IS NULL) AS users_count,
       (SELECT COUNT(*)::int FROM public.vehicles v WHERE v.assigned_department_id = d.id AND v.archived_at IS NULL) AS vehicles_count
     FROM public.departments d
     WHERE d.archived_at IS NULL
     ORDER BY d.org_type ASC, d.name ASC`
  );

  return <DepartmentsManager initialDepartments={rows} canManage={canManage} />;
}
