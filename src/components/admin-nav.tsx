"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AdminNavBadges {
  openShifts?: number;
  pendingFuel?: number;
  pendingMaintenance?: number;
  openAnomalies?: number;
  unreadAlerts?: number;
}

interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  count?: number;
}

export function AdminNav({
  canAudit,
  canManageUsers = false,
  badges = {},
}: {
  canAudit: boolean;
  canManageUsers?: boolean;
  badges?: AdminNavBadges;
}) {
  const pathname = usePathname();
  const items: NavItem[] = [
    { href: "/admin", label: "Overview", exact: true },
    ...(canManageUsers ? [{ href: "/admin/users", label: "Users" }] : []),
    { href: "/admin/vehicles", label: "Vehicles" },
    { href: "/admin/drivers", label: "Drivers" },
    { href: "/admin/activities", label: "Daily Activities", count: badges.openShifts },
    { href: "/admin/tracking", label: "Map Tracking" },
    { href: "/admin/fuel", label: "Fuel Approvals", count: badges.pendingFuel },
    { href: "/admin/maintenance", label: "Expenses & Maintenance", count: badges.pendingMaintenance },
    { href: "/admin/anomalies", label: "Anomalies", count: badges.openAnomalies },
    { href: "/admin/alerts", label: "Alerts", count: badges.unreadAlerts },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/locations", label: "Campus Points" },
    { href: "/admin/departments", label: "Departments" },
    ...(canAudit ? [{ href: "/admin/audit-logs", label: "Audit Logs" }] : []),
  ];

  return (
    <nav className="nav-rail" aria-label="Fleet administration sections">
      {items.map((item) => {
        const isActive = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const showCount = typeof item.count === "number" && item.count > 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-pill ${isActive ? "nav-pill-active" : ""}`}
            aria-current={isActive ? "page" : undefined}
          >
            <span>{item.label}</span>
            {showCount && (
              <span
                className={`nav-pill-count ${isActive ? "nav-pill-count-active" : ""}`}
                aria-label={`${item.count} pending`}
              >
                {item.count! > 99 ? "99+" : item.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
