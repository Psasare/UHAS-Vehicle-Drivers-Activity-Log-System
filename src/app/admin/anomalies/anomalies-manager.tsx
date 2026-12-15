"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, Eye } from "lucide-react";
import { DropdownMenu, type DropdownMenuOption } from "@/components/ui/dropdown-menu";

export interface AdminAnomalyItem {
  id: string;
  vehicle_registration: string;
  driver_name: string | null;
  flag_type: string;
  severity: string;
  details_json: Record<string, unknown>;
  driver_explanation: string | null;
  status: string;
  created_at: string;
}

function formatDetailKey(key: string): string {
  return key
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

function formatDetailValue(val: unknown): string {
  if (val === null || val === undefined) return "None";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function AnomaliesManager({
  initialAnomalies,
  canManage,
}: {
  initialAnomalies: AdminAnomalyItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [anomalies, setAnomalies] = useState(initialAnomalies);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStatus(id: string, status: "acknowledged" | "resolved" | "dismissed") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/anomalies/${id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not update anomaly flag.");
        return;
      }
      const listRes = await fetch("/api/v1/anomalies");
      if (listRes.ok) {
        const listJson = await listRes.json();
        setAnomalies(listJson.anomalies);
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Fuel &amp; Distance Anomaly Flags ({anomalies.length})</h2>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Flag</th>
              <th>Vehicle / Driver</th>
              <th>Details &amp; Driver Note</th>
              <th>Status</th>
              {canManage && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {anomalies.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 5 : 4} className="muted">
                  No anomaly flags recorded.
                </td>
              </tr>
            ) : (
              anomalies.map((a) => {
                const detailEntries =
                  a.details_json && typeof a.details_json === "object"
                    ? Object.entries(a.details_json)
                    : [];

                return (
                  <tr key={a.id}>
                    <td>
                      <span className={a.severity === "high" ? "badge badge-warn" : "badge badge-muted"}>
                        {a.flag_type.replaceAll("_", " ")}
                      </span>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        Severity: {a.severity}
                      </div>
                    </td>
                    <td>
                      <strong>{a.vehicle_registration}</strong>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        {a.driver_name || "Unassigned"}
                      </div>
                    </td>
                    <td>
                      {detailEntries.length > 0 ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {detailEntries.map(([k, v]) => (
                            <span key={k} className="badge badge-muted" style={{ fontSize: "0.74rem" }}>
                              {formatDetailKey(k)}: {formatDetailValue(v)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="muted">No additional metrics</span>
                      )}
                      {a.driver_explanation && (
                        <div style={{ marginTop: 6, fontSize: "0.85rem" }}>
                          <strong>Driver note:</strong> {a.driver_explanation}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={a.status === "open" ? "badge badge-warn" : "badge"}>
                        {a.status}
                      </span>
                    </td>
                    {canManage && (
                      <td>
                        <DropdownMenu
                          ariaLabel={`Actions for anomaly on ${a.vehicle_registration}`}
                          disabled={busyId === a.id}
                          options={[
                            ...(a.status === "open"
                              ? ([
                                  {
                                    label: "Acknowledge",
                                    Icon: <Eye size={15} />,
                                    onClick: () => {
                                      void handleStatus(a.id, "acknowledged");
                                    },
                                  },
                                ] satisfies DropdownMenuOption[])
                              : []),
                            {
                              label: "Mark resolved",
                              Icon: <CheckCircle2 size={15} />,
                              disabled: a.status === "resolved",
                              onClick: () => {
                                void handleStatus(a.id, "resolved");
                              },
                            },
                            {
                              label: "Dismiss flag",
                              Icon: <Ban size={15} />,
                              tone: "danger",
                              disabled: a.status === "dismissed",
                              onClick: () => {
                                void handleStatus(a.id, "dismissed");
                              },
                            },
                          ]}
                        >
                          {busyId === a.id ? "Updating..." : "Actions"}
                        </DropdownMenu>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
