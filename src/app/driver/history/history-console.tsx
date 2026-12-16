"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCheck, Eye, RefreshCw } from "lucide-react";
import { ReceiptModal } from "@/components/receipt-modal";

interface ShiftHistoryItem {
  id: string;
  work_date: string;
  status: string;
  vehicle_registration: string;
  vehicle_label: string;
  opening_odometer_km: string;
  closing_odometer_km: string | null;
  has_checklist_problem: boolean;
  condition_notes: string | null;
  client_checked_in_at: string;
  client_checked_out_at: string | null;
  trip_count: number;
  total_trip_km: string;
}

interface ShiftLogHistoryItem {
  id: string;
  shift_id: string | null;
  vehicle_registration: string | null;
  log_type: string;
  severity: string;
  title: string;
  notes: string;
  location_name: string | null;
  photo_key: string | null;
  client_occurred_at: string;
}

interface FuelHistoryItem {
  id: string;
  vehicle_registration: string;
  litres_normalized: string;
  total_cost: string;
  fuel_station: string;
  approval_status: string;
  review_note: string | null;
  client_occurred_at: string;
}

interface ExpenseHistoryItem {
  id: string;
  vehicle_registration: string;
  work_type: string;
  description: string;
  cost: string;
  approval_status: string;
  review_note: string | null;
  client_occurred_at: string;
}

interface DriverAlertItem {
  id: string;
  alert_type: string;
  title: string;
  message: string;
  due_date: string | null;
  is_read: boolean;
  created_at: string;
}

interface DriverHistoryPayload {
  shifts: ShiftHistoryItem[];
  shift_logs: ShiftLogHistoryItem[];
  fuel_entries: FuelHistoryItem[];
  expenses: ExpenseHistoryItem[];
  alerts: DriverAlertItem[];
}

export function DriverHistoryConsole() {
  const router = useRouter();
  const [data, setData] = useState<DriverHistoryPayload | null>(null);
  const [tab, setTab] = useState<"alerts" | "shifts" | "logs" | "approvals">("alerts");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ url: string; title: string } | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/driver/history", { cache: "no-store" });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setError(json?.error || "Could not load your history.");
        return;
      }
      const json: DriverHistoryPayload = await res.json();
      setData(json);
    } catch {
      setError("Network error while loading your history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleMarkAlertRead(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/alerts/${id}/read`, { method: "POST" });
      if (res.ok) {
        await loadHistory();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAllRead() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/alerts/read-all", { method: "POST" });
      if (res.ok) {
        await loadHistory();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const metrics = useMemo(() => {
    if (!data) {
      return {
        unreadAlerts: 0,
        totalTrips: 0,
        approvedExpenses: 0,
        approvedFuel: 0,
        needsCorrection: 0,
      };
    }
    const unreadAlerts = data.alerts.filter((a) => !a.is_read).length;
    const totalTrips = data.shifts.reduce((sum, s) => sum + Number(s.trip_count || 0), 0);
    const approvedExpenses = data.expenses
      .filter((e) => e.approval_status === "approved")
      .reduce((sum, e) => sum + Number(e.cost || 0), 0);
    const approvedFuel = data.fuel_entries
      .filter((f) => f.approval_status === "approved")
      .reduce((sum, f) => sum + Number(f.total_cost || 0), 0);
    const needsCorrection =
      data.expenses.filter((e) => e.approval_status === "needs_correction").length +
      data.fuel_entries.filter((f) => f.approval_status === "needs_correction").length;
    return { unreadAlerts, totalTrips, approvedExpenses, approvedFuel, needsCorrection };
  }, [data]);

  if (loading && !data) {
    return <div className="card muted">Loading your shifts, logs, and alerts...</div>;
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section className="grid" aria-label="Driver history summary">
        <div className="card">
          <div className="muted">Unread alerts</div>
          <div className="stat-value num">{metrics.unreadAlerts}</div>
        </div>
        <div className="card">
          <div className="muted">Shifts logged</div>
          <div className="stat-value num">{data?.shifts.length ?? 0}</div>
          <div className="muted" style={{ fontSize: "0.76rem" }}>
            {metrics.totalTrips} trip{metrics.totalTrips === 1 ? "" : "s"}
          </div>
        </div>
        <div className="card">
          <div className="muted">Approved expenses</div>
          <div className="stat-value num">GHS {metrics.approvedExpenses.toFixed(2)}</div>
        </div>
        <div className="card">
          <div className="muted">Approved fuel</div>
          <div className="stat-value num">GHS {metrics.approvedFuel.toFixed(2)}</div>
        </div>
      </section>

      {metrics.needsCorrection > 0 && (
        <div className="alert-banner">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <strong>
              {metrics.needsCorrection} submitted entr{metrics.needsCorrection === 1 ? "y needs" : "ies need"} correction
              from your reviewer.
            </strong>
            <div className="row" style={{ gap: 8 }}>
              <Link href="/driver/expenses" className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8rem" }}>
                Review expenses
              </Link>
              <Link href="/driver/fuel" className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8rem" }}>
                Review fuel
              </Link>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="filter-bar">
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`nav-pill ${tab === "alerts" ? "nav-pill-active" : ""}`}
              onClick={() => setTab("alerts")}
            >
              Personal alerts ({metrics.unreadAlerts})
            </button>
            <button
              type="button"
              className={`nav-pill ${tab === "shifts" ? "nav-pill-active" : ""}`}
              onClick={() => setTab("shifts")}
            >
              Past shifts ({data?.shifts.length ?? 0})
            </button>
            <button
              type="button"
              className={`nav-pill ${tab === "logs" ? "nav-pill-active" : ""}`}
              onClick={() => setTab("logs")}
            >
              Duty &amp; incident logs ({data?.shift_logs.length ?? 0})
            </button>
            <button
              type="button"
              className={`nav-pill ${tab === "approvals" ? "nav-pill-active" : ""}`}
              onClick={() => setTab("approvals")}
            >
              Approvals ({(data?.expenses.length ?? 0) + (data?.fuel_entries.length ?? 0)})
            </button>
          </div>

          <div className="row" style={{ gap: 8 }}>
            {tab === "alerts" && metrics.unreadAlerts > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => void handleMarkAllRead()}
              >
                <CheckCheck size={15} />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading}
              onClick={() => void loadHistory()}
            >
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {error && <p className="error">{error}</p>}

        {tab === "alerts" && (
          <div className="table-wrap">
            {!data || data.alerts.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                No personal alerts right now. License reminders, returned receipts, and shift notices will appear here.
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Message</th>
                    <th>Due Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.alerts.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <span className={a.is_read ? "badge badge-muted" : "badge badge-warn"}>
                          {a.alert_type.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <strong>{a.title}</strong>
                        <div className="muted" style={{ fontSize: "0.82rem" }}>
                          {a.message}
                        </div>
                      </td>
                      <td className="num">{a.due_date || "-"}</td>
                      <td>
                        {a.is_read ? (
                          <span className="muted">Read</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                            disabled={busy}
                            onClick={() => void handleMarkAlertRead(a.id)}
                          >
                            Mark read
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "shifts" && (
          <div className="table-wrap">
            {!data || data.shifts.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                No shifts logged yet.
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Vehicle</th>
                    <th>Odometer / Trips</th>
                    <th>Check-In &amp; Handover Notes</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.shifts.map((s) => (
                    <tr key={s.id}>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        <strong>{s.work_date}</strong>
                        <div className="muted" style={{ fontSize: "0.76rem" }}>
                          In {new Date(s.client_checked_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          {s.client_checked_out_at
                            ? ` · Out ${new Date(s.client_checked_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                            : ""}
                        </div>
                      </td>
                      <td>
                        <strong>{s.vehicle_registration}</strong>
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {s.vehicle_label}
                        </div>
                      </td>
                      <td className="num" style={{ fontSize: "0.84rem" }}>
                        {s.opening_odometer_km}
                        {s.closing_odometer_km ? ` -> ${s.closing_odometer_km} km` : " km"}
                        <div className="muted" style={{ fontSize: "0.76rem" }}>
                          {s.trip_count} trip{s.trip_count === 1 ? "" : "s"} · {s.total_trip_km} km
                        </div>
                      </td>
                      <td style={{ fontSize: "0.82rem" }}>
                        {s.has_checklist_problem && (
                          <span className="badge badge-danger" style={{ marginRight: 6 }}>
                            Pre-trip fault
                          </span>
                        )}
                        {s.condition_notes || <span className="muted">No notes</span>}
                      </td>
                      <td>
                        <span
                          className={
                            s.status === "closed"
                              ? "badge"
                              : s.status === "open"
                                ? "badge badge-warn"
                                : "badge badge-danger"
                          }
                        >
                          {s.status.replaceAll("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "logs" && (
          <div className="table-wrap">
            {!data || data.shift_logs.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                No duty notes, standby logs, or incidents recorded yet.
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Type</th>
                    <th>Vehicle &amp; Details</th>
                    <th>Photo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.shift_logs.map((l) => (
                    <tr key={l.id}>
                      <td className="num" style={{ whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                        {new Date(l.client_occurred_at).toLocaleString()}
                      </td>
                      <td>
                        <span
                          className={
                            l.severity === "urgent"
                              ? "badge badge-danger"
                              : l.severity === "warning"
                                ? "badge badge-warn"
                                : "badge badge-muted"
                          }
                        >
                          {l.log_type.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <strong>{l.title}</strong>
                        {l.vehicle_registration && (
                          <span className="muted" style={{ marginLeft: 6, fontSize: "0.78rem" }}>
                            ({l.vehicle_registration})
                          </span>
                        )}
                        <div className="muted" style={{ fontSize: "0.8rem" }}>
                          {l.location_name ? `${l.location_name} · ` : ""}
                          {l.notes}
                        </div>
                      </td>
                      <td>
                        {l.photo_key ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                            onClick={() =>
                              setPhotoPreview({
                                url: `/api/v1/media/${l.photo_key}`,
                                title: l.title,
                              })
                            }
                          >
                            <Eye size={13} />
                            <span>View</span>
                          </button>
                        ) : (
                          <span className="muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "approvals" && (
          <div className="table-wrap">
            {!data || (data.expenses.length === 0 && data.fuel_entries.length === 0) ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                No fuel or expense submissions yet.
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category &amp; Vehicle</th>
                    <th>Amount</th>
                    <th>Status &amp; Reviewer Note</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...data.expenses.map((e) => ({
                      key: `exp-${e.id}`,
                      kind: "expense" as const,
                      occurred: e.client_occurred_at,
                      vehicle: e.vehicle_registration,
                      title: `${e.work_type.replaceAll("_", " ")}: ${e.description}`,
                      amount: e.cost,
                      status: e.approval_status,
                      note: e.review_note,
                    })),
                    ...data.fuel_entries.map((f) => ({
                      key: `fuel-${f.id}`,
                      kind: "fuel" as const,
                      occurred: f.client_occurred_at,
                      vehicle: f.vehicle_registration,
                      title: `Fuel (${f.litres_normalized} L at ${f.fuel_station})`,
                      amount: f.total_cost,
                      status: f.approval_status,
                      note: f.review_note,
                    })),
                  ]
                    .sort((a, b) => new Date(b.occurred).getTime() - new Date(a.occurred).getTime())
                    .map((row) => (
                      <tr key={row.key}>
                        <td className="num" style={{ whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                          {new Date(row.occurred).toLocaleDateString()}
                        </td>
                        <td>
                          <strong>{row.vehicle}</strong>
                          <div className="muted" style={{ fontSize: "0.8rem" }}>
                            {row.title}
                          </div>
                        </td>
                        <td className="num" style={{ whiteSpace: "nowrap" }}>
                          GHS {Number(row.amount).toFixed(2)}
                        </td>
                        <td>
                          <span
                            className={
                              row.status === "approved"
                                ? "badge"
                                : row.status === "submitted"
                                  ? "badge badge-muted"
                                  : row.status === "rejected"
                                    ? "badge badge-danger"
                                    : "badge badge-warn"
                            }
                          >
                            {row.status.replaceAll("_", " ")}
                          </span>
                          {row.note && (
                            <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
                              {row.note}
                            </div>
                          )}
                          {row.status === "needs_correction" && (
                            <div style={{ marginTop: 6 }}>
                              <Link
                                href={row.kind === "fuel" ? "/driver/fuel" : "/driver/expenses"}
                                className="btn btn-secondary"
                                style={{ padding: "4px 9px", fontSize: "0.74rem" }}
                              >
                                Fix &amp; resubmit
                              </Link>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      <ReceiptModal
        url={photoPreview?.url ?? null}
        title={photoPreview?.title ?? "Attachment"}
        onClose={() => setPhotoPreview(null)}
      />
    </div>
  );
}
