"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  Car,
  FileSearch,
  Fuel,
  Home,
  LayoutDashboard,
  MapPin,
  Navigation,
  UserCheck,
  UserCircle,
  Users,
  Wrench,
} from "lucide-react";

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
  icon: React.ReactNode;
  exact?: boolean;
  count?: number;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export function AdminNav({
  canAudit,
  canManageUsers = false,
  badges = {},
  userName,
  workspaceTitle = "Fleet Administration",
}: {
  canAudit: boolean;
  canManageUsers?: boolean;
  badges?: AdminNavBadges;
  userName?: string;
  workspaceTitle?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const groups: NavGroup[] = [
    {
      title: "Operations",
      items: [
        { href: "/dashboard", label: "Dashboard", icon: <Home size={16} />, exact: true },
        { href: "/admin", label: "Fleet Overview", icon: <LayoutDashboard size={16} />, exact: true },
        {
          href: "/admin/activities",
          label: "Daily Activities",
          icon: <Activity size={16} />,
          count: badges.openShifts,
        },
        { href: "/admin/tracking", label: "Map Tracking", icon: <Navigation size={16} /> },
        { href: "/admin/vehicles", label: "Vehicles", icon: <Car size={16} /> },
        { href: "/admin/drivers", label: "Drivers", icon: <UserCheck size={16} /> },
      ],
    },
    {
      title: "Approvals & Oversight",
      items: [
        {
          href: "/admin/fuel",
          label: "Fuel Approvals",
          icon: <Fuel size={16} />,
          count: badges.pendingFuel,
        },
        {
          href: "/admin/maintenance",
          label: "Expenses & Repairs",
          icon: <Wrench size={16} />,
          count: badges.pendingMaintenance,
        },
        {
          href: "/admin/anomalies",
          label: "Anomalies",
          icon: <AlertTriangle size={16} />,
          count: badges.openAnomalies,
        },
        {
          href: "/admin/alerts",
          label: "Alert Center",
          icon: <Bell size={16} />,
          count: badges.unreadAlerts,
        },
        { href: "/admin/reports", label: "Reports", icon: <BarChart3 size={16} /> },
      ],
    },
    {
      title: "Directory & Setup",
      items: [
        ...(canManageUsers ? [{ href: "/admin/users", label: "User Accounts", icon: <Users size={16} /> }] : []),
        { href: "/admin/locations", label: "Campus Points", icon: <MapPin size={16} /> },
        { href: "/admin/departments", label: "Departments", icon: <Building2 size={16} /> },
        ...(canAudit ? [{ href: "/admin/audit-logs", label: "Audit Logs", icon: <FileSearch size={16} /> }] : []),
      ],
    },
    {
      title: "Account",
      items: [{ href: "/profile", label: "My Profile", icon: <UserCircle size={16} />, exact: true }],
    },
  ];

  const allItems = groups.flatMap((g) => g.items);

  function isItemActive(item: NavItem): boolean {
    if (pendingHref) {
      return pendingHref === item.href;
    }
    return item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  function handleNavigateClick(item: NavItem) {
    const alreadyHere = item.exact ? pathname === item.href : pathname === item.href;
    if (!alreadyHere) {
      setPendingHref(item.href);
    }
  }

  return (
    <>
      <aside className="admin-sidebar" aria-label="Fleet navigation">
        <div className="admin-sidebar-head">
          <div className="admin-sidebar-title">{workspaceTitle}</div>
          {userName && <div className="admin-sidebar-sub">{userName}</div>}
        </div>

        <div className="admin-sidebar-scroll">
          {groups.map((group) => (
            <div key={group.title} className="admin-nav-group">
              <div className="admin-nav-group-title">{group.title}</div>
              <div className="admin-nav-group-list">
                {group.items.map((item) => {
                  const isActive = isItemActive(item);
                  const isLoading = pendingHref === item.href && pathname !== item.href;
                  const showCount = typeof item.count === "number" && item.count > 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onMouseEnter={() => router.prefetch(item.href)}
                      onFocus={() => router.prefetch(item.href)}
                      onClick={() => handleNavigateClick(item)}
                      className={`admin-side-link ${isActive ? "admin-side-link-active" : ""}`}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <span className="admin-side-link-main">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {isLoading ? (
                        <span className="admin-nav-spinner" aria-hidden="true" />
                      ) : showCount ? (
                        <span
                          className={`nav-pill-count ${isActive ? "nav-pill-count-active" : ""}`}
                          aria-label={`${item.count} pending`}
                        >
                          {item.count! > 99 ? "99+" : item.count}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>

      <nav className="admin-mobile-rail" aria-label="Fleet administration sections">
        {allItems.map((item) => {
          const isActive = isItemActive(item);
          const showCount = typeof item.count === "number" && item.count > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => handleNavigateClick(item)}
              className={`nav-pill ${isActive ? "nav-pill-active" : ""}`}
              style={{ whiteSpace: "nowrap", flexShrink: 0 }}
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
    </>
  );
}
