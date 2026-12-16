"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Car, ClipboardList, Fuel, Receipt, UserCircle } from "lucide-react";

export interface DriverNavBadges {
  hasOpenShift?: boolean;
  expensesNeedFix?: number;
  fuelNeedAction?: number;
  unreadAlerts?: number;
}

interface DriverNavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  exact?: boolean;
  count?: number;
  liveDot?: boolean;
}

export function DriverNav({
  driverName,
  vehicleLabel,
  badges = {},
}: {
  driverName: string;
  vehicleLabel?: string | null;
  badges?: DriverNavBadges;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const items: DriverNavItem[] = [
    {
      href: "/driver",
      label: "Daily Shift & Trips",
      icon: <ClipboardList size={16} />,
      exact: true,
      liveDot: badges.hasOpenShift,
    },
    {
      href: "/driver/expenses",
      label: "Vehicle Expenses",
      icon: <Receipt size={16} />,
      count: badges.expensesNeedFix,
    },
    {
      href: "/driver/fuel",
      label: "Fuel & Receipts",
      icon: <Fuel size={16} />,
      count: badges.fuelNeedAction,
    },
    {
      href: "/driver/history",
      label: "My History & Alerts",
      icon: <Bell size={16} />,
      count: badges.unreadAlerts,
    },
  ];

  function isItemActive(item: DriverNavItem): boolean {
    if (pendingHref) return pendingHref === item.href;
    return item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  function handleClick(item: DriverNavItem) {
    if (pathname !== item.href) {
      setPendingHref(item.href);
    }
  }

  return (
    <>
      <aside className="admin-sidebar" aria-label="Driver workspace navigation">
        <div className="admin-sidebar-head">
          <div className="admin-sidebar-title">Driver Workspace</div>
          <div className="admin-sidebar-sub">{driverName}</div>
          {vehicleLabel && (
            <div
              style={{
                marginTop: 8,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 9px",
                borderRadius: 999,
                background: "var(--uhas-leaf-50)",
                color: "var(--uhas-forest-900)",
                fontSize: "0.72rem",
                fontWeight: 700,
              }}
            >
              <Car size={13} />
              <span>{vehicleLabel}</span>
            </div>
          )}
        </div>

        <div className="admin-sidebar-scroll">
          <div className="admin-nav-group">
            <div className="admin-nav-group-title">Daily Operations</div>
            <div className="admin-nav-group-list">
              {items.map((item) => {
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
                    onClick={() => handleClick(item)}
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
                        aria-label={`${item.count} attention items`}
                      >
                        {item.count! > 99 ? "99+" : item.count}
                      </span>
                    ) : item.liveDot ? (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 999,
                          background: isActive ? "var(--uhas-gold-400)" : "#10b981",
                          flexShrink: 0,
                        }}
                        title="Shift currently open"
                      />
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="admin-nav-group">
            <div className="admin-nav-group-title">Account</div>
            <div className="admin-nav-group-list">
              <Link
                href="/profile"
                prefetch={true}
                onMouseEnter={() => router.prefetch("/profile")}
                className="admin-side-link"
              >
                <span className="admin-side-link-main">
                  <UserCircle size={16} />
                  <span>My Profile</span>
                </span>
              </Link>
            </div>
          </div>
        </div>
      </aside>

      <nav className="admin-mobile-rail" aria-label="Driver sections">
        {items.map((item) => {
          const isActive = isItemActive(item);
          const showCount = typeof item.count === "number" && item.count > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => handleClick(item)}
              className={`nav-pill ${isActive ? "nav-pill-active" : ""}`}
              style={{ whiteSpace: "nowrap", flexShrink: 0 }}
              aria-current={isActive ? "page" : undefined}
            >
              <span>{item.label}</span>
              {showCount && (
                <span className={`nav-pill-count ${isActive ? "nav-pill-count-active" : ""}`}>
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
