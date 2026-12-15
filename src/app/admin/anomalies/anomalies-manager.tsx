"use client";

import { useMemo, useState } from "react";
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
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "acknowledged" | "resolved" | "dismissed">("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | "high" | "medium" | "low">("all");
  const [search, setSearch] = useState("");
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return anomalies.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (severityFilter !== "all" && a.severity !== severityFilter) return false;
      if (!q) return true;
      return [a.vehicle_registration, a.driver_name, a.flag_type, a.severity, a.driver_explanation]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [anomalies, statusFilter, severityFilter, search]);

  return (
    <div className="card">
      <div className="filter-bar">
        <h2 style={{ margin: 0 }}>Fuel &amp; Distance Anomaly Flags ({filtered.length})</h2>
        <input
          type="search"
          className="search-input"
          placeholder="Search plate, driver, flag type, note..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="filter-bar">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {(
            [
              ["all", "All statuses"],
              ["open", "Open"],
              ["acknowledged", "Acknowledged"],
              ["resolved", "Resolved"],
              ["dismissed", "Dismissed"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`nav-pill ${statusFilter === key ? "nav-pill-active" : ""}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {(
            [
              ["all", "Any severity"],
              ["high", "High"],
              ["medium", "Medium"],
              ["low", "Low"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`nav-pill ${severityFilter === key ? "nav-pill-active" : ""}`}
              onClick={() => setSeverityFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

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
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 5 : 4} className="muted">
                  {anomalies.length === 0
                    ? "No anomaly flags recorded."
                    : "No anomaly flags match the current filters."}
                </td>
              </tr>
            ) : (
              filtered.map((a) => {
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
