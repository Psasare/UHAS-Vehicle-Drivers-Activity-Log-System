import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { query, syncFleetUser } from "@/lib/db";
import { getFullUserProfile } from "@/lib/user-profile";
import { BrandHeader } from "@/components/uhas-brand";
import { AccountMenu } from "@/components/account-menu";
import { ProfileManager, type DepartmentOption } from "./profile-manager";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  const user = await syncFleetUser(session.user);

  const [profile, departmentsRes] = await Promise.all([
    getFullUserProfile(user.id),
    query<DepartmentOption>(
      `SELECT id, name, org_type
       FROM public.departments
       WHERE archived_at IS NULL
       ORDER BY name ASC`
    ),
  ]);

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
            Upload your passport photo and keep your personal details and password up to date.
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
