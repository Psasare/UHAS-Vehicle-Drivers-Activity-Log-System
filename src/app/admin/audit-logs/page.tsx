import { auth } from "@/lib/auth/server";
import { syncFleetUser } from "@/lib/db";
import { queryAuditLogs } from "@/lib/audit-query";
import { AuditLogsViewer } from "./audit-logs-viewer";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);

  if (!["fleet_officer", "it_admin", "supervisory_admin", "management_auditor"].includes(user.role)) {
    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Audit Logs Restricted</h2>
        <p className="muted">Only Fleet Officers, IT Admins, and Management Auditors can view the audit trail.</p>
      </div>
    );
  }

  const initialData = await queryAuditLogs({ page: 1, limit: 50 });

  return <AuditLogsViewer initialData={initialData} />;
}
