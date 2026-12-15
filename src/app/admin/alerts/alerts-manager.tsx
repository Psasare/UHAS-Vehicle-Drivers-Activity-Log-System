"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCheck, ExternalLink } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";

export interface AdminAlertItem {
  id: string;
  alert_type: string;
  title: string;
  message: string;
  entity_type?: string | null;
  entity_id?: string | null;
  due_date: string | null;
  is_read: boolean;
  created_at: string;
}

function resolveAlertLink(alert: AdminAlertItem): { href: string; label: string } {
  const type = (alert.entity_type || alert.alert_type || "").toLowerCase();
  if (type.includes("vehicle") || type.includes("service") || type.includes("insurance") || type.includes("roadworthiness")) {
    return { href: "/admin/vehicles", label: "Open vehicles" };
  }
  if (type.includes("driver") || type.includes("license")) {
    return { href: "/admin/drivers", label: "Open drivers" };
  }
  if (type.includes("shift") || type.includes("checklist")) {
    return { href: "/admin/activities", label: "Open daily activities" };
  }
  if (type.includes("anomaly")) {
    return { href: "/admin/anomalies", label: "Open anomalies" };
  }
  if (type.includes("fuel")) {
    return { href: "/admin/fuel", label: "Open fuel" };
  }
  if (type.includes("maintenance")) {
    return { href: "/admin/maintenance", label: "Open expenses" };
  }
  return { href: "/admin", label: "Open overview" };
}

export function AlertsManager({
  initialAlerts,
  canManage,
}: {
  initialAlerts: AdminAlertItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [alerts, setAlerts] = useState(initialAlerts);
  const [readFilter, setReadFilter] = useState<"all" | "unread" | "read">("all");
  const [search, setSearch] = useState("");
  const [running, setRunning] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshAlerts() {
    const res = await fetch("/api/v1/alerts");
    if (res.ok) {
      const json = await res.json();
      setAlerts(json.alerts);
    }
    router.refresh();
  }

  async function handleRunScan() {
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/jobs/daily-alerts", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not run alert scan.");
        return;
      }
      const s = json.summary;
      setNotice(
        `Daily alert scan finished: ${s.serviceDue} service, ${s.licenseExpiry} license, ${s.insuranceExpiry} insurance, ${s.roadworthinessExpiry} roadworthiness, ${s.unclosedShifts} unclosed shift alerts created.`
      );
      await refreshAlerts();
    } finally {
      setRunning(false);
    }
  }

  async function handleMarkRead(id: string) {
    const res = await fetch(`/api/v1/alerts/${id}/read`, { method: "POST" });
    if (res.ok) {
      await refreshAlerts();
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/alerts/read-all", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not mark alerts as read.");
        return;
      }
      setNotice(`Marked ${json.updated_count} unread alert${json.updated_count === 1 ? "" : "s"} as read.`);
      await refreshAlerts();
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadCount = useMemo(() => alerts.filter((a) => !a.is_read).length, [alerts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((a) => {
      if (readFilter === "unread" && a.is_read) return false;
      if (readFilter === "read" && !a.is_read) return false;
      if (!q) return true;
      return [a.alert_type, a.title, a.message, a.due_date]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [alerts, readFilter, search]);

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0 }}>Alert Center ({unreadCount} unread)</h2>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {unreadCount > 0 && (
            <button
              className="btn btn-secondary"
              type="button"
              disabled={markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck size={15} />
              <span>{markingAll ? "Marking..." : "Mark all read"}</span>
            </button>
          )}
          {canManage && (
            <button className="btn" type="button" disabled={running} onClick={handleRunScan}>
              {running ? "Scanning..." : "Run Daily Alert Scan"}
            </button>
          )}
        </div>
      </div>

      <div className="filter-bar">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {(
            [
              ["all", `All (${alerts.length})`],
              ["unread", `Unread (${unreadCount})`],
              ["read", `Read (${alerts.length - unreadCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`nav-pill ${readFilter === key ? "nav-pill-active" : ""}`}
              onClick={() => setReadFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="search-input"
          placeholder="Search alert type, title, details..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p style={{ color: "var(--primary)", fontWeight: 600 }}>{notice}</p>}

      {filtered.length === 0 ? (
        <p className="muted">
          {alerts.length === 0 ? "No alerts recorded yet." : "No alerts match the current filter."}
        </p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Details</th>
                <th>Due Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => {
                const target = resolveAlertLink(a);
                return (
                  <tr key={a.id}>
                    <td>
                      <span className={a.is_read ? "badge badge-muted" : "badge badge-warn"}>
                        {a.alert_type.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td>
                      <strong>{a.title}</strong>
                      <div className="muted" style={{ fontSize: "0.84rem" }}>
                        {a.message}
                      </div>
                    </td>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>
                      {a.due_date || "-"}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                        <Link
                          href={target.href}
                          className="btn btn-secondary"
                          style={{ padding: "5px 9px", fontSize: "0.78rem", whiteSpace: "nowrap" }}
                        >
                          <ExternalLink size={13} />
                          <span>{target.label}</span>
                        </Link>
                        {a.is_read ? (
                          <span className="muted" style={{ fontSize: "0.8rem" }}>
                            Read
                          </span>
                        ) : (
                          <DropdownMenu
                            ariaLabel={`Actions for alert ${a.title}`}
                            options={[
                              {
                                label: "Mark as read",
                                Icon: <CheckCheck size={15} />,
                                onClick: () => {
                                  void handleMarkRead(a.id);
                                },
                              },
                            ]}
                          >
                            Actions
                          </DropdownMenu>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
