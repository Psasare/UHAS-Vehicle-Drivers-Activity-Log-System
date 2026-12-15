"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";
import type { FleetReportData } from "@/lib/reports";

export function ReportsViewer({
  initialReport,
  departments,
  canPickDepartment,
}: {
  initialReport: FleetReportData;
  departments: { id: string; name: string }[];
  canPickDepartment: boolean;
}) {
  const [report, setReport] = useState(initialReport);
  const [from, setFrom] = useState(initialReport.filters.from);
  const [to, setTo] = useState(initialReport.filters.to);
  const [departmentId, setDepartmentId] = useState(initialReport.filters.department_id || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function buildQueryString(extra = "") {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (canPickDepartment && departmentId) params.set("department_id", departmentId);
    if (extra) {
      for (const [k, v] of new URLSearchParams(extra)) params.set(k, v);
    }
    return params.toString();
  }

  function formatIsoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  async function applyRange(nextFrom: string, nextTo: string, nextDept = departmentId) {
    setFrom(nextFrom);
    setTo(nextTo);
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nextFrom) params.set("from", nextFrom);
      if (nextTo) params.set("to", nextTo);
      if (canPickDepartment && nextDept) params.set("department_id", nextDept);
      const res = await fetch(`/api/v1/reports/summary?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not load report.");
        return;
      }
      setReport(json.report);
    } finally {
      setLoading(false);
    }
  }

  function applyPreset(preset: "today" | "7d" | "month" | "30d") {
    const now = new Date();
    const todayStr = formatIsoDate(now);
    if (preset === "today") {
      void applyRange(todayStr, todayStr);
      return;
    }
    if (preset === "7d") {
      const start = new Date(now);
      start.setUTCDate(start.getUTCDate() - 6);
      void applyRange(formatIsoDate(start), todayStr);
      return;
    }
    if (preset === "month") {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      void applyRange(formatIsoDate(start), todayStr);
      return;
    }
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - 29);
    void applyRange(formatIsoDate(start), todayStr);
  }

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    await applyRange(from, to, departmentId);
  }

  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <h2 style={{ margin: 0 }}>Management Reports &amp; Exports</h2>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button type="button" className="nav-pill" disabled={loading} onClick={() => applyPreset("today")}>
              Today
            </button>
            <button type="button" className="nav-pill" disabled={loading} onClick={() => applyPreset("7d")}>
              Last 7 days
            </button>
            <button type="button" className="nav-pill" disabled={loading} onClick={() => applyPreset("month")}>
              This month
            </button>
            <button type="button" className="nav-pill" disabled={loading} onClick={() => applyPreset("30d")}>
              Last 30 days
            </button>
          </div>
        </div>
        <form onSubmit={handleApply}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="r-from">From Date</label>
              <DatePicker id="r-from" value={from} onChange={setFrom} placeholder="Select start date" />
            </div>
            <div className="field">
              <label htmlFor="r-to">To Date</label>
              <DatePicker id="r-to" value={to} onChange={setTo} placeholder="Select end date" />
            </div>
            {canPickDepartment && (
              <div className="field">
                <label htmlFor="r-dept">Department</label>
                <SelectMenu
                  id="r-dept"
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
          {error && <p className="error">{error}</p>}
          <div className="row" style={{ gap: 10 }}>
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Generating..." : "Apply Filters"}
            </button>
            <DropdownMenu
              ariaLabel="Export fleet report"
              options={[
                {
                  label: "Export Excel (.xlsx)",
                  Icon: <FileSpreadsheet size={15} />,
                  onClick: () => {
                    window.location.assign(`/api/v1/reports/export?${buildQueryString("format=xlsx")}`);
                  },
                },
                {
                  label: "Export PDF (.pdf)",
                  Icon: <FileText size={15} />,
                  onClick: () => {
                    window.location.assign(`/api/v1/reports/export?${buildQueryString("format=pdf")}`);
                  },
                },
              ]}
            >
              Export report
            </DropdownMenu>
          </div>
        </form>
      </div>

      <div className="grid">
        <div className="card">
          <div className="muted">Completed Trips</div>
          <div className="stat-value">{report.summary.total_trips}</div>
        </div>
        <div className="card">
          <div className="muted">Distance (km)</div>
          <div className="stat-value">{report.summary.total_distance_km}</div>
        </div>
        <div className="card">
          <div className="muted">Approved Fuel (L)</div>
          <div className="stat-value">{report.summary.approved_fuel_litres}</div>
        </div>
        <div className="card">
          <div className="muted">Fuel Cost (GHS)</div>
          <div className="stat-value">{report.summary.approved_fuel_cost.toFixed(2)}</div>
        </div>
        <div className="card">
          <div className="muted">Avg km/L</div>
          <div className="stat-value">{report.summary.avg_km_per_litre ?? "-"}</div>
        </div>
        <div className="card">
          <div className="muted">Daily Expenses (GHS)</div>
          <div className="stat-value num">{(report.summary.approved_daily_expenses_cost ?? 0).toFixed(2)}</div>
        </div>
        <div className="card">
          <div className="muted">Workshop Maintenance (GHS)</div>
          <div className="stat-value num">
            {(report.summary.approved_workshop_maintenance_cost ?? report.summary.approved_maintenance_cost).toFixed(2)}
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>By Department</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Department</th>
                <th>Trips</th>
                <th>Distance (km)</th>
                <th>Fuel (L)</th>
                <th>Fuel Cost (GHS)</th>
                <th>Maintenance (GHS)</th>
              </tr>
            </thead>
            <tbody>
              {report.by_department.map((d) => (
                <tr key={d.department_id}>
                  <td>
                    <strong>{d.department_name}</strong>
                  </td>
                  <td>{d.trips_count}</td>
                  <td>{d.distance_km}</td>
                  <td>{d.fuel_litres}</td>
                  <td>{d.fuel_cost.toFixed(2)}</td>
                  <td>{d.maintenance_cost.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>By Vehicle</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Trips</th>
                <th>Distance (km)</th>
                <th>Fuel (L)</th>
                <th>Avg km/L</th>
                <th>Fuel Cost (GHS)</th>
                <th>Maint. (GHS)</th>
              </tr>
            </thead>
            <tbody>
              {report.by_vehicle.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted">
                    No vehicles in scope.
                  </td>
                </tr>
              ) : (
                report.by_vehicle.map((v) => (
                  <tr key={v.vehicle_id}>
                    <td>
                      <strong>{v.registration_number}</strong> <span className="muted">({v.make_model})</span>
                    </td>
                    <td>{v.trips_count}</td>
                    <td>{v.distance_km}</td>
                    <td>{v.fuel_litres}</td>
                    <td>{v.avg_km_per_litre ?? "-"}</td>
                    <td>{v.fuel_cost.toFixed(2)}</td>
                    <td>{v.maintenance_cost.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
