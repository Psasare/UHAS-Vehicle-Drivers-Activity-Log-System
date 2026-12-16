import { redirect } from "next/navigation";
import { getCachedFleetUser } from "@/lib/auth/session-cache";
import { formatRoleLabel } from "@/lib/auth/roles";
import { query } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { AccountMenu } from "@/components/account-menu";
import { DriverNav } from "@/components/driver-nav";

export const dynamic = "force-dynamic";

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const user = await getCachedFleetUser();
  if (!user) {
    redirect("/auth/sign-in");
  }

  const summaryRes = await query<{
    vehicle_reg: string | null;
    open_shift_count: string;
    expenses_need_fix: string;
    fuel_need_action: string;
    unread_alerts: string;
  }>(
    `SELECT
       (SELECT v.registration_number
        FROM public.vehicles v
        WHERE v.archived_at IS NULL AND (v.assigned_driver_id = $1 OR v.assigned_department_id = $2)
        ORDER BY (v.assigned_driver_id = $1) DESC, v.registration_number ASC
        LIMIT 1) AS vehicle_reg,
       (SELECT COUNT(*)::text
        FROM public.daily_shifts
        WHERE driver_id = $1 AND status = 'open' AND archived_at IS NULL) AS open_shift_count,
       (SELECT COUNT(*)::text
        FROM public.maintenance_entries
        WHERE reported_by_driver_id = $1 AND approval_status = 'needs_correction' AND archived_at IS NULL) AS expenses_need_fix,
       (
         (SELECT COUNT(*) FROM public.fuel_entries WHERE driver_id = $1 AND approval_status = 'needs_correction' AND archived_at IS NULL)
         + (SELECT COUNT(*) FROM public.anomaly_flags WHERE driver_id = $1 AND status = 'open' AND driver_explanation IS NULL)
       )::text AS fuel_need_action,
       (SELECT COUNT(*)::text
        FROM public.alerts
        WHERE target_user_id = $1 AND is_read = FALSE) AS unread_alerts`,
    [user.id, user.department_id]
  );

  const row = summaryRes.rows[0];
  const badges = {
    hasOpenShift: Number(row?.open_shift_count ?? 0) > 0,
    expensesNeedFix: Number(row?.expenses_need_fix ?? 0),
    fuelNeedAction: Number(row?.fuel_need_action ?? 0),
    unreadAlerts: Number(row?.unread_alerts ?? 0),
  };

  return (
    <>
      <BrandHeader
        href="/driver"
        subtitle="Driver Workspace"
        rightSlot={
          <>
            <span className="badge">{formatRoleLabel(user.role)}</span>
            <AccountMenu label={user.full_name} role={user.role} />
          </>
        }
      />

      <main className="admin-shell">
        <div className="admin-shell-body">
          <DriverNav
            driverName={user.full_name}
            vehicleLabel={row?.vehicle_reg ?? null}
            badges={badges}
          />
          <div className="admin-shell-content">
            <div style={{ maxWidth: 960 }}>{children}</div>
          </div>
        </div>
      </main>
    </>
  );
}
