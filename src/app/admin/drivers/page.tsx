import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";
import { DriversManager, type DriverItem } from "./drivers-manager";

export const dynamic = "force-dynamic";

export default async function AdminDriversPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  const canManage = ADMIN_MANAGER_ROLES.includes(user.role);

  const scopeParams: unknown[] = [];
  let scopeSql = "";
  if (user.role === "department_head") {
    scopeParams.push(user.department_id ?? "00000000-0000-0000-0000-000000000000");
    scopeSql = "AND u.department_id = $1";
  }

  const [driversRes, deptsRes] = await Promise.all([
    query<DriverItem>(
      `SELECT
         u.id,
         u.auth_user_id,
         u.staff_id,
         u.phone_number,
         u.email,
         u.full_name,
         u.gender,
         u.department_id,
         d.name AS department_name,
         u.account_status,
         dp.license_number,
         dp.license_class,
         dp.license_expiry_date::text,
         v.registration_number AS assigned_vehicle_reg
       FROM public.users u
       LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
       LEFT JOIN public.departments d ON d.id = u.department_id AND d.archived_at IS NULL
       LEFT JOIN public.vehicles v ON v.assigned_driver_id = u.id AND v.archived_at IS NULL
       WHERE u.role = 'driver' AND u.archived_at IS NULL ${scopeSql}
       ORDER BY u.full_name ASC`,
      scopeParams
    ),
    query<{ id: string; name: string }>(
      `SELECT id, name FROM public.departments WHERE archived_at IS NULL ORDER BY name ASC`
    ),
  ]);

  return <DriversManager initialDrivers={driversRes.rows} departments={deptsRes.rows} canManage={canManage} />;
}
