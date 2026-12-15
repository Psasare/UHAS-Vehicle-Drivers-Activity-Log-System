import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";
import { UsersManager, type AdminUserItem, type DepartmentOption } from "./users-manager";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  if (!ADMIN_MANAGER_ROLES.includes(user.role)) {
    redirect("/admin/vehicles");
  }

  const [usersRes, departmentsRes] = await Promise.all([
    query<AdminUserItem>(
      `SELECT
         u.id,
         u.auth_user_id,
         u.staff_id,
         u.phone_number,
         u.email,
         u.full_name,
         u.gender,
         u.role,
         u.department_id,
         d.name AS department_name,
         u.account_status,
         u.is_disabled,
         dp.license_number,
         dp.license_class,
         dp.license_expiry_date::text,
         u.created_at::text
       FROM public.users u
       LEFT JOIN public.departments d ON d.id = u.department_id AND d.archived_at IS NULL
       LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
       WHERE u.archived_at IS NULL
       ORDER BY
         CASE u.role
           WHEN 'supervisory_admin' THEN 0
           WHEN 'it_admin' THEN 1
           WHEN 'fleet_officer' THEN 2
           WHEN 'department_head' THEN 3
           WHEN 'management_auditor' THEN 4
           ELSE 5
         END,
         u.full_name ASC`
    ),
    query<DepartmentOption>(
      `SELECT id, name, org_type
       FROM public.departments
       WHERE archived_at IS NULL
       ORDER BY name ASC`
    ),
  ]);

  return (
    <UsersManager
      initialUsers={usersRes.rows}
      departments={departmentsRes.rows}
      currentUserId={user.id}
      currentUserRole={user.role}
    />
  );
}
