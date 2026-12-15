import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES, ADMIN_VIEW_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { syncFleetUser } from "@/lib/db";
import { getFullUserProfile } from "@/lib/user-profile";
import { BrandHeader } from "@/components/uhas-brand";
import { AdminNav } from "@/components/admin-nav";
import { AccountMenu } from "@/components/account-menu";
import { UserProfileCard } from "@/components/user-profile-card";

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
  const fullProfile = await getFullUserProfile(user.id);

  return (
    <>
      <BrandHeader
        href="/dashboard"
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
          {fullProfile ? (
            <UserProfileCard profile={fullProfile} variant="compact" />
          ) : (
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
          )}

          <AdminNav canAudit={canAudit} canManageUsers={canManageUsers} />
        </div>

        {children}
      </main>
    </>
  );
}
