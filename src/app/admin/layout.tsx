import Link from "next/link";
import { redirect } from "next/navigation";
import { ADMIN_MANAGER_ROLES, ADMIN_VIEW_ROLES } from "@/lib/auth/rbac";
import { formatRoleLabel } from "@/lib/auth/roles";
import { getCachedFleetUser } from "@/lib/auth/session-cache";
import { getAdminNavBadges, getWorkspaceLabelForRole } from "@/lib/admin-badges";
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
  const workspaceTitle = getWorkspaceLabelForRole(user.role);
  const badges = await getAdminNavBadges(user);

  return (
    <>
      <BrandHeader
        href="/admin"
        subtitle={workspaceTitle}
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
            workspaceTitle={workspaceTitle}
          />
          <div className="admin-shell-content">{children}</div>
        </div>
      </main>
    </>
  );
}
