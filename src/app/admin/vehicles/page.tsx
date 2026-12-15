import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";
import { VehiclesManager, type VehicleItem } from "./vehicles-manager";

export const dynamic = "force-dynamic";

export default async function AdminVehiclesPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  const canManage = ADMIN_MANAGER_ROLES.includes(user.role);

  const scopeParams: unknown[] = [];
  let scopeSql = "";
  if (user.role === "department_head") {
    scopeParams.push(user.department_id ?? "00000000-0000-0000-0000-000000000000");
    scopeSql = "AND v.assigned_department_id = $1";
  }

  const [vehiclesRes, driversRes, deptsRes] = await Promise.all([
    query<VehicleItem>(
      `SELECT
         v.id,
         v.registration_number,
         v.chassis_number,
         v.vehicle_type,
         v.make,
         v.model,
         v.model_year,
         v.fuel_type,
         v.tank_capacity_litres::text,
         v.expected_km_per_litre_min::text,
         v.expected_km_per_litre_max::text,
         v.current_odometer_km::text,
         v.odometer_status,
         v.assigned_driver_id,
         u.full_name AS assigned_driver_name,
         v.assigned_department_id,
         d.name AS assigned_department_name,
         v.next_service_due_date::text,
         v.next_service_due_km::text,
         v.insurance_expiry_date::text,
         v.roadworthiness_expiry_date::text
       FROM public.vehicles v
       LEFT JOIN public.users u ON u.id = v.assigned_driver_id AND u.archived_at IS NULL
       LEFT JOIN public.departments d ON d.id = v.assigned_department_id AND d.archived_at IS NULL
       WHERE v.archived_at IS NULL ${scopeSql}
       ORDER BY v.registration_number ASC`,
      scopeParams
    ),
    query<{ id: string; full_name: string }>(
      `SELECT id, full_name FROM public.users WHERE role = 'driver' AND archived_at IS NULL ORDER BY full_name ASC`
    ),
    query<{ id: string; name: string }>(
      `SELECT id, name FROM public.departments WHERE archived_at IS NULL ORDER BY name ASC`
    ),
  ]);

  return (
    <VehiclesManager
      initialVehicles={vehiclesRes.rows}
      drivers={driversRes.rows}
      departments={deptsRes.rows}
      canManage={canManage}
    />
  );
}
