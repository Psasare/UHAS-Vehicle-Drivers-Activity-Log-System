"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";

export interface AdminAlertItem {
  id: string;
  alert_type: string;
  title: string;
  message: string;
  due_date: string | null;
  is_read: boolean;
  created_at: string;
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
  const [running, setRunning] = useState(false);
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

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Alert Center ({alerts.filter((a) => !a.is_read).length} unread)</h2>
        {canManage && (
          <button className="btn" type="button" disabled={running} onClick={handleRunScan}>
            {running ? "Scanning..." : "Run Daily Alert Scan"}
          </button>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p style={{ color: "var(--primary)", fontWeight: 600 }}>{notice}</p>}

      {alerts.length === 0 ? (
        <p className="muted">No alerts recorded yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Details</th>
                <th>Due Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => (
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
                  <td>{a.due_date || "-"}</td>
                  <td>
                    {a.is_read ? (
                      <span className="muted">Read</span>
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
