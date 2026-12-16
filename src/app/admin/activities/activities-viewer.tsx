"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Eye, MapPin, RefreshCw, ShieldAlert } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { SelectMenu } from "@/components/ui/select-menu";
import { ReceiptModal } from "@/components/receipt-modal";
import type { AdminShiftActivity } from "@/app/api/v1/activities/route";

const CHECKLIST_LABELS: Record<string, string> = {
  tyres: "Tyres",
  lights: "Lights",
  oil: "Engine Oil",
  brakes: "Brakes",
  warning_lights: "Warning Lights",
  body_damage: "Body Condition",
};

function formatCheckLabel(key: string): string {
  return (
    CHECKLIST_LABELS[key] ||
    key
      .split("_")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
      .join(" ")
  );
}

function isCheckOk(val: unknown): boolean {
  if (val === true) return true;
  if (typeof val === "string") {
    const lower = val.toLowerCase();
    return lower === "ok" || lower === "pass" || lower === "good" || lower === "none" || lower === "clear";
  }
  return false;
}

export function ActivitiesViewer({
  initialShifts,
  departments,
  canPickDepartment,
  canManage,
}: {
  initialShifts: AdminShiftActivity[];
  departments: { id: string; name: string }[];
  canPickDepartment: boolean;
  canManage: boolean;
}) {
  const router = useRouter();
  const [shifts, setShifts] = useState(initialShifts);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed" | "flagged_unclosed">("all");
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(initialShifts[0]?.id ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [closingShift, setClosingShift] = useState<AdminShiftActivity | null>(null);
  const [closeOdometer, setCloseOdometer] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [savingClose, setSavingClose] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<{ url: string; title: string } | null>(null);

  function startForceClose(shift: AdminShiftActivity) {
    setError(null);
    setNotice(null);
    if (closingShift?.id === shift.id) {
      setClosingShift(null);
      return;
    }
    const maxTripOdo = shift.trips.reduce((max, t) => {
      const endVal = t.end_odometer_km ? Number(t.end_odometer_km) : Number(t.start_odometer_km);
      return Number.isFinite(endVal) && endVal > max ? endVal : max;
    }, Number(shift.opening_odometer_km));
    setClosingShift(shift);
    setCloseOdometer(String(maxTripOdo));
    setCloseReason("");
  }

  async function handleForceClose(e: React.FormEvent) {
    e.preventDefault();
    if (!closingShift) return;
    setError(null);
    setNotice(null);
    setSavingClose(true);
    try {
      const res = await fetch(`/api/v1/shifts/${closingShift.id}/force-close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          closing_odometer_km: Number(closeOdometer),
          reason: closeReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not force-close shift.");
        return;
      }
      const cancelledSuffix =
        json.cancelled_trips_count > 0
          ? ` (${json.cancelled_trips_count} in-progress trip${json.cancelled_trips_count === 1 ? "" : "s"} cancelled).`
          : ".";
      setNotice(
        `Force-closed shift for ${closingShift.driver_name} on ${closingShift.vehicle_registration}${cancelledSuffix}`
      );
      setClosingShift(null);
      setCloseReason("");
      await fetchActivities();
      router.refresh();
    } finally {
      setSavingClose(false);
    }
  }

  async function fetchActivities(overrides?: {
    status?: "all" | "open" | "closed" | "flagged_unclosed";
    problemsOnly?: boolean;
    from?: string;
    to?: string;
    departmentId?: string;
    q?: string;
  }) {
    setLoading(true);
    setError(null);
    try {
      const nextStatus = overrides?.status ?? statusFilter;
      const nextProblems = overrides?.problemsOnly ?? problemsOnly;
      const nextFrom = overrides?.from ?? fromDate;
      const nextTo = overrides?.to ?? toDate;
      const nextDept = overrides?.departmentId ?? departmentId;
      const nextQ = overrides?.q ?? search;

      const params = new URLSearchParams();
      if (nextStatus !== "all") params.set("status", nextStatus);
      if (nextProblems) params.set("problems_only", "true");
      if (nextFrom) params.set("from", nextFrom);
      if (nextTo) params.set("to", nextTo);
      if (canPickDepartment && nextDept) params.set("department_id", nextDept);
      if (nextQ.trim()) params.set("q", nextQ.trim());

      const res = await fetch(`/api/v1/activities?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not load daily activities.");
        return;
      }
      setShifts(json.shifts || []);
    } finally {
      setLoading(false);
    }
  }

  const stats = useMemo(() => {
    let open = 0;
    let faults = 0;
    let tripCount = 0;
    let totalKm = 0;
    for (const s of shifts) {
      if (s.status === "open") open += 1;
      if (s.has_checklist_problem) faults += 1;
      tripCount += s.trips.length;
      if (s.closing_odometer_km) {
        const diff = Number(s.closing_odometer_km) - Number(s.opening_odometer_km);
        if (Number.isFinite(diff) && diff > 0) totalKm += diff;
      }
    }
    return { open, faults, tripCount, totalKm: Math.round(totalKm * 10) / 10 };
  }, [shifts]);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section className="grid" aria-label="Daily activity summary">
        <div className="card">
          <div className="muted">Shifts shown</div>
          <div className="stat-value num">{shifts.length}</div>
        </div>
        <div className="card">
          <div className="muted">Currently open</div>
          <div className="stat-value num">{stats.open}</div>
        </div>
        <div className="card">
          <div className="muted">Pre-trip faults flagged</div>
          <div className="stat-value num">{stats.faults}</div>
        </div>
        <div className="card">
          <div className="muted">Linked trips</div>
          <div className="stat-value num">{stats.tripCount}</div>
        </div>
        <div className="card">
          <div className="muted">Closed shift distance (km)</div>
          <div className="stat-value num">{stats.totalKm}</div>
        </div>
      </section>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Daily Driver Activity &amp; Shift Logs</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
              Review driver shift check-ins, pre-trip vehicle inspections, odometer changes, and completed trips.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => void fetchActivities()}
          >
            <RefreshCw size={15} />
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchActivities();
          }}
        >
          <div className="form-grid-3" style={{ marginBottom: 12 }}>
            <div className="field">
              <label htmlFor="act-search">Search driver, plate, or notes</label>
              <input
                id="act-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="act-from">From Date</label>
              <DatePicker id="act-from" value={fromDate} onChange={setFromDate} placeholder="Start date" />
            </div>
            <div className="field">
              <label htmlFor="act-to">To Date</label>
              <DatePicker id="act-to" value={toDate} onChange={setToDate} placeholder="End date" />
            </div>
            {canPickDepartment && (
              <div className="field">
                <label htmlFor="act-dept">Department / Unit</label>
                <SelectMenu
                  id="act-dept"
                  value={departmentId}
                  onChange={setDepartmentId}
                  options={[
                    { value: "", label: "All Departments" },
                    ...departments.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                />
              </div>
            )}
          </div>

          <div className="filter-bar">
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {(
                [
                  ["all", "All shifts"],
                  ["open", "Open"],
                  ["closed", "Closed"],
                  ["flagged_unclosed", "Flagged unclosed"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`nav-pill ${statusFilter === key ? "nav-pill-active" : ""}`}
                  onClick={() => {
                    setStatusFilter(key);
                    void fetchActivities({ status: key });
                  }}
                >
                  {label}
                </button>
              ))}

              <button
                type="button"
                className={`nav-pill ${problemsOnly ? "nav-pill-active" : ""}`}
                onClick={() => {
                  const next = !problemsOnly;
                  setProblemsOnly(next);
                  void fetchActivities({ problemsOnly: next });
                }}
              >
                Pre-trip faults only
              </button>
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button type="submit" className="btn" disabled={loading}>
                Apply filters
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setStatusFilter("all");
                  setProblemsOnly(false);
                  setFromDate("");
                  setToDate("");
                  setDepartmentId("");
                  setSearch("");
                  void fetchActivities({
                    status: "all",
                    problemsOnly: false,
                    from: "",
                    to: "",
                    departmentId: "",
                    q: "",
                  });
                }}
              >
                Reset
              </button>
            </div>
          </div>
        </form>

        {error && <p className="error">{error}</p>}
        {notice && <p style={{ color: "var(--uhas-emerald-600)", fontWeight: 600 }}>{notice}</p>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date &amp; Times</th>
                <th>Driver &amp; Unit</th>
                <th>Vehicle</th>
                <th>Pre-Trip Check</th>
                <th>Odometer &amp; Trips</th>
                <th>Status</th>
                <th>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {shifts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted">
                    No driver shifts match the current filter.
                  </td>
                </tr>
              ) : (
                shifts.map((shift) => {
                  const isExpanded = expandedId === shift.id;
                  const odoDiff =
                    shift.closing_odometer_km !== null
                      ? Math.round((Number(shift.closing_odometer_km) - Number(shift.opening_odometer_km)) * 10) / 10
                      : null;
                  const checkEntries = Object.entries(shift.checklist_json || {});

                  return (
                    <Fragment key={shift.id}>
                      <tr>
                        <td className="num" style={{ whiteSpace: "nowrap" }}>
                          <strong>{shift.work_date}</strong>
                          <div className="muted" style={{ fontSize: "0.76rem" }}>
                            In {new Date(shift.client_checked_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            {shift.client_checked_out_at
                              ? ` · Out ${new Date(shift.client_checked_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                              : " · Active"}
                          </div>
                        </td>
                        <td>
                          <strong>{shift.driver_name}</strong>
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {shift.department_name}
                            {shift.driver_staff_id ? ` · ${shift.driver_staff_id}` : ""}
                          </div>
                        </td>
                        <td>
                          <strong>{shift.vehicle_registration}</strong>
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {shift.vehicle_label}
                          </div>
                        </td>
                        <td>
                          {shift.has_checklist_problem ? (
                            <span className="badge badge-danger">Fault flagged</span>
                          ) : (
                            <span className="badge">Clear</span>
                          )}
                          {shift.condition_notes && (
                            <div className="muted" style={{ fontSize: "0.76rem", maxWidth: 220 }}>
                              {shift.condition_notes}
                            </div>
                          )}
                        </td>
                        <td className="num" style={{ fontSize: "0.84rem" }}>
                          {shift.opening_odometer_km}
                          {shift.closing_odometer_km ? ` -> ${shift.closing_odometer_km} km` : " km"}
                          <div className="muted" style={{ fontSize: "0.76rem" }}>
                            {odoDiff !== null ? `${odoDiff} km · ` : ""}
                            {shift.trips.length} trip{shift.trips.length === 1 ? "" : "s"}
                          </div>
                        </td>
                        <td>
                          <span
                            className={
                              shift.status === "closed"
                                ? "badge"
                                : shift.status === "open"
                                  ? "badge badge-warn"
                                  : "badge badge-danger"
                            }
                          >
                            {shift.status.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td>
                          <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                              onClick={() => setExpandedId(isExpanded ? null : shift.id)}
                            >
                              {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                              <span>{isExpanded ? "Hide" : "Details"}</span>
                            </button>
                            {canManage && shift.status !== "closed" && (
                              <button
                                type="button"
                                className="btn btn-danger"
                                style={{ padding: "6px 10px", fontSize: "0.78rem", whiteSpace: "nowrap" }}
                                onClick={() => startForceClose(shift)}
                              >
                                <ShieldAlert size={14} />
                                <span>{closingShift?.id === shift.id ? "Cancel" : "Force-close"}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {canManage && closingShift?.id === shift.id && (
                        <tr>
                          <td colSpan={7} style={{ background: "#fef2f2", padding: "16px 20px" }}>
                            <form onSubmit={handleForceClose}>
                              <div style={{ marginBottom: 10, fontSize: "0.88rem", color: "#991b1b" }}>
                                <strong>
                                  Force-close shift for {shift.driver_name} ({shift.vehicle_registration})
                                </strong>
                                <div style={{ fontSize: "0.8rem", marginTop: 2 }}>
                                  Unblocks the driver and vehicle for future check-ins and cancels any trip still in
                                  progress. Opening odometer: {shift.opening_odometer_km} km.
                                </div>
                              </div>
                              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                                <div className="field" style={{ marginBottom: 0 }}>
                                  <label htmlFor={`fc-odo-${shift.id}`}>Closing Odometer (km)</label>
                                  <input
                                    id={`fc-odo-${shift.id}`}
                                    type="number"
                                    step="0.1"
                                    min={Number(shift.opening_odometer_km)}
                                    required
                                    value={closeOdometer}
                                    onChange={(e) => setCloseOdometer(e.target.value)}
                                  />
                                </div>
                                <div className="field" style={{ marginBottom: 0, gridColumn: "span 2" }}>
                                  <label htmlFor={`fc-reason-${shift.id}`}>Admin Reason / Note</label>
                                  <input
                                    id={`fc-reason-${shift.id}`}
                                    required
                                    minLength={3}
                                    value={closeReason}
                                    onChange={(e) => setCloseReason(e.target.value)}
                                  />
                                </div>
                              </div>
                              <div className="row" style={{ gap: 8 }}>
                                <button type="submit" className="btn btn-danger" disabled={savingClose}>
                                  {savingClose ? "Closing shift..." : "Confirm force-close"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={savingClose}
                                  onClick={() => setClosingShift(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}

                      {isExpanded && (
                        <tr>
                          <td colSpan={7} style={{ background: "var(--uhas-surface-subtle)", padding: "16px 18px" }}>
                            <div style={{ display: "grid", gap: 14 }}>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: "0.84rem", marginBottom: 8 }}>
                                  Pre-Trip Safety Checklist
                                </div>
                                {checkEntries.length === 0 ? (
                                  <span className="muted" style={{ fontSize: "0.82rem" }}>
                                    No checklist items recorded.
                                  </span>
                                ) : (
                                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                                    {checkEntries.map(([key, val]) => {
                                      const ok = isCheckOk(val);
                                      return (
                                        <span key={key} className={ok ? "badge" : "badge badge-danger"}>
                                          {formatCheckLabel(key)}: {typeof val === "boolean" ? (val ? "OK" : "Issue") : String(val)}
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}
                                {shift.condition_notes && (
                                  <p style={{ margin: "8px 0 0", fontSize: "0.84rem" }}>
                                    <strong>Condition notes:</strong> {shift.condition_notes}
                                  </p>
                                )}
                              </div>

                              <div>
                                <div
                                  className="row"
                                  style={{ justifyContent: "space-between", marginBottom: 8, gap: 10 }}
                                >
                                  <span style={{ fontWeight: 700, fontSize: "0.84rem" }}>
                                    Trips in this shift ({shift.trips.length})
                                  </span>
                                  <Link
                                    href="/admin/tracking"
                                    className="btn btn-secondary"
                                    style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                                  >
                                    <MapPin size={14} />
                                    <span>Open Map Tracking</span>
                                  </Link>
                                </div>

                                {shift.trips.length === 0 ? (
                                  <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                                    No trips logged during this shift yet.
                                  </p>
                                ) : (
                                  <div className="table-wrap">
                                    <table>
                                      <thead>
                                        <tr>
                                          <th>Route</th>
                                          <th>Purpose &amp; Passengers</th>
                                          <th>Odometer / Distance</th>
                                          <th>Status</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {shift.trips.map((trip) => (
                                          <tr key={trip.id}>
                                            <td>
                                              <strong>{trip.start_place_name}</strong>
                                              {" -> "}
                                              <strong>{trip.end_place_name || "In progress"}</strong>
                                              <div className="muted" style={{ fontSize: "0.75rem" }}>
                                                {new Date(trip.client_started_at).toLocaleTimeString([], {
                                                  hour: "2-digit",
                                                  minute: "2-digit",
                                                })}
                                                {trip.client_ended_at
                                                  ? ` to ${new Date(trip.client_ended_at).toLocaleTimeString([], {
                                                      hour: "2-digit",
                                                      minute: "2-digit",
                                                    })}`
                                                  : ""}
                                              </div>
                                            </td>
                                            <td>
                                              <div>{trip.purpose.replaceAll("_", " ")}</div>
                                              {(trip.passengers_summary || trip.notes) && (
                                                <div className="muted" style={{ fontSize: "0.76rem" }}>
                                                  {[trip.passengers_summary, trip.notes].filter(Boolean).join(" · ")}
                                                </div>
                                              )}
                                            </td>
                                            <td className="num" style={{ fontSize: "0.82rem" }}>
                                              {trip.start_odometer_km}
                                              {trip.end_odometer_km ? ` -> ${trip.end_odometer_km} km` : " km"}
                                              {trip.official_distance_km && (
                                                <div className="muted" style={{ fontSize: "0.75rem" }}>
                                                  Official: {trip.official_distance_km} km
                                                </div>
                                              )}
                                            </td>
                                            <td>
                                              <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                                                <span
                                                  className={
                                                    trip.status === "completed"
                                                      ? "badge"
                                                      : trip.status === "in_progress"
                                                        ? "badge badge-warn"
                                                        : "badge badge-muted"
                                                  }
                                                >
                                                  {trip.status.replaceAll("_", " ")}
                                                </span>
                                                <Link
                                                  href={`/admin/tracking?trip=${trip.id}`}
                                                  className="btn btn-secondary"
                                                  style={{ padding: "4px 8px", fontSize: "0.74rem", whiteSpace: "nowrap" }}
                                                >
                                                  <MapPin size={13} />
                                                  <span>Map</span>
                                                </Link>
                                              </div>
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>

                              <div>
                                <div style={{ fontWeight: 700, fontSize: "0.84rem", marginBottom: 8 }}>
                                  Shift Duty Notes &amp; Incidents ({shift.logs?.length ?? 0})
                                </div>
                                {!shift.logs || shift.logs.length === 0 ? (
                                  <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                                    No duty notes, standby logs, or incidents recorded during this shift.
                                  </p>
                                ) : (
                                  <div className="table-wrap">
                                    <table>
                                      <thead>
                                        <tr>
                                          <th>Time</th>
                                          <th>Type</th>
                                          <th>Summary &amp; Notes</th>
                                          <th>Photo</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {shift.logs.map((logItem) => (
                                          <tr key={logItem.id}>
                                            <td className="num" style={{ whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                                              {new Date(logItem.client_occurred_at).toLocaleTimeString([], {
                                                hour: "2-digit",
                                                minute: "2-digit",
                                              })}
                                            </td>
                                            <td>
                                              <span
                                                className={
                                                  logItem.severity === "urgent"
                                                    ? "badge badge-danger"
                                                    : logItem.severity === "warning"
                                                      ? "badge badge-warn"
                                                      : "badge badge-muted"
                                                }
                                              >
                                                {logItem.log_type.replaceAll("_", " ")}
                                              </span>
                                            </td>
                                            <td>
                                              <strong>{logItem.title}</strong>
                                              <div className="muted" style={{ fontSize: "0.78rem" }}>
                                                {logItem.location_name ? `${logItem.location_name} · ` : ""}
                                                {logItem.notes}
                                              </div>
                                            </td>
                                            <td>
                                              {logItem.photo_key ? (
                                                <button
                                                  type="button"
                                                  className="btn btn-secondary"
                                                  style={{ padding: "4px 8px", fontSize: "0.74rem" }}
                                                  onClick={() =>
                                                    setPhotoPreview({
                                                      url: `/api/v1/media/${logItem.photo_key}`,
                                                      title: `${shift.vehicle_registration} · ${logItem.title}`,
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
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReceiptModal
        url={photoPreview?.url ?? null}
        title={photoPreview?.title ?? "Attachment"}
        onClose={() => setPhotoPreview(null)}
      />
    </div>
  );
}
