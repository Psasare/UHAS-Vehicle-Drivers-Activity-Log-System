import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { query, syncFleetUser } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { AccountMenu } from "@/components/account-menu";
import { ProfileManager, type DepartmentOption, type UserProfileData } from "./profile-manager";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  const user = await syncFleetUser(session.user);

  const [profileRes, departmentsRes] = await Promise.all([
    query<UserProfileData>(
      `SELECT
         u.id,
         u.staff_id,
         u.phone_number,
         u.email,
         u.full_name,
         u.gender,
         u.role,
         u.department_id,
         d.name AS department_name,
         u.account_status,
         dp.license_number,
         dp.license_class,
         dp.license_expiry_date::text
       FROM public.users u
       LEFT JOIN public.departments d ON d.id = u.department_id AND d.archived_at IS NULL
       LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
       WHERE u.id = $1 AND u.archived_at IS NULL
       LIMIT 1`,
      [user.id]
    ),
    query<DepartmentOption>(
      `SELECT id, name, org_type
       FROM public.departments
       WHERE archived_at IS NULL
       ORDER BY name ASC`
    ),
  ]);

  const profile = profileRes.rows[0];
  if (!profile) {
    redirect("/dashboard");
  }

  const canEditDepartment = ADMIN_MANAGER_ROLES.includes(user.role);

  return (
    <>
      <BrandHeader
        href="/dashboard"
        subtitle="Account Settings"
        rightSlot={
          <>
            <span className="badge">{formatRoleLabel(user.role)}</span>
            <AccountMenu label={user.full_name} role={user.role} />
          </>
        }
      />

      <main className="container-narrow">
        <div style={{ marginBottom: 20 }}>
          <h1 style={{ margin: "0 0 6px", fontSize: "1.6rem", letterSpacing: "-0.03em" }}>My profile</h1>
          <p className="muted" style={{ margin: 0 }}>
            Update your personal details and password for your UHAS Fleet account.
          </p>
        </div>

        <ProfileManager
          initialProfile={profile}
          departments={departmentsRes.rows}
          canEditDepartment={canEditDepartment}
        />
      </main>
    </>
  );
}
