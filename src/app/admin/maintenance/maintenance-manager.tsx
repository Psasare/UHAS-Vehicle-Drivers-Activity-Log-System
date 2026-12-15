"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, Wrench, XCircle } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";
import { ReceiptModal } from "@/components/receipt-modal";

const DAILY_EXPENSE_TYPES = new Set([
  "car_wash",
  "tolls_parking",
  "lubricants_fluids",
  "spare_parts",
  "daily_expense",
]);

const WORKSHOP_TYPES = new Set(["routine_service", "repair", "tyres", "battery", "other"]);

export interface AdminMaintenanceEntry {
  id: string;
  vehicle_registration: string;
  reported_by_name: string | null;
  department_name: string;
  work_type: string;
  description: string;
  parts_replaced: string | null;
  workshop_name: string | null;
  cost: string;
  odometer_km: string | null;
  receipt_photo_key: string | null;
  next_service_due_date_set: string | null;
  next_service_due_km_set: string | null;
  approval_status: string;
  review_note: string | null;
  client_occurred_at: string;
}

export function MaintenanceManager({
  initialEntries,
  vehicles,
  canManage,
}: {
  initialEntries: AdminMaintenanceEntry[];
  vehicles: { id: string; registration_number: string; make: string; model: string }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [categoryFilter, setCategoryFilter] = useState<"all" | "daily_expenses" | "workshop" | "faults">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [search, setSearch] = useState("");
  const [receiptPreview, setReceiptPreview] = useState<{ url: string; title: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id || "");
  const [workType, setWorkType] = useState("routine_service");
  const [description, setDescription] = useState("");
  const [partsReplaced, setPartsReplaced] = useState("");
  const [workshopName, setWorkshopName] = useState("");
  const [cost, setCost] = useState("0");
  const [odometerKm, setOdometerKm] = useState("");
  const [nextServiceDate, setNextServiceDate] = useState("");
  const [nextServiceKm, setNextServiceKm] = useState("");

  async function refreshEntries() {
    const res = await fetch("/api/v1/maintenance");
    if (res.ok) {
      const json = await res.json();
      setEntries(json.maintenance_entries);
    }
    router.refresh();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicle_id: vehicleId,
          work_type: workType,
          description,
          parts_replaced: partsReplaced || null,
          workshop_name: workshopName || null,
          cost: Number(cost),
          odometer_km: odometerKm ? Number(odometerKm) : null,
          next_service_due_date_set: nextServiceDate || null,
          next_service_due_km_set: nextServiceKm ? Number(nextServiceKm) : null,
          auto_approve: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not record maintenance entry.");
        return;
      }
      setDescription("");
      setPartsReplaced("");
      setWorkshopName("");
      setCost("0");
      setNextServiceDate("");
      setNextServiceKm("");
      await refreshEntries();
    } finally {
      setSaving(false);
    }
  }

  async function handleReview(id: string, decision: "approved" | "needs_correction" | "rejected") {
    const noteText = (notes[id] || "").trim();
    if ((decision === "needs_correction" || decision === "rejected") && !noteText) {
      setError("Enter a review note before requesting a correction or rejecting.");
      return;
    }

    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/maintenance/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          review_note: noteText || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not update maintenance entry status.");
        return;
      }
      setNotes((prev) => ({ ...prev, [id]: "" }));
      await refreshEntries();
    } finally {
      setBusyId(null);
    }
  }

  const counts = useMemo(() => {
    let pending = 0;
    let daily = 0;
    let workshop = 0;
    let faults = 0;
    for (const e of entries) {
      if (e.approval_status === "submitted" || e.approval_status === "needs_correction") pending += 1;
      if (e.work_type === "driver_issue_report") faults += 1;
      else if (DAILY_EXPENSE_TYPES.has(e.work_type)) daily += 1;
      else if (WORKSHOP_TYPES.has(e.work_type)) workshop += 1;
    }
    return { pending, daily, workshop, faults };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (categoryFilter === "daily_expenses" && !DAILY_EXPENSE_TYPES.has(e.work_type)) return false;
      if (categoryFilter === "workshop" && !WORKSHOP_TYPES.has(e.work_type)) return false;
      if (categoryFilter === "faults" && e.work_type !== "driver_issue_report") return false;
      if (
        statusFilter === "pending" &&
        e.approval_status !== "submitted" &&
        e.approval_status !== "needs_correction"
      ) {
        return false;
      }
      if (statusFilter === "approved" && e.approval_status !== "approved") return false;
      if (statusFilter === "rejected" && e.approval_status !== "rejected") return false;
      if (!q) return true;
      return [
        e.vehicle_registration,
        e.reported_by_name,
        e.department_name,
        e.work_type,
        e.description,
        e.workshop_name,
        e.parts_replaced,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [entries, categoryFilter, statusFilter, search]);

  return (
    <>
      {canManage && (
        <details className="disclosure">
          <summary>
            <span>Record maintenance or routine service</span>
            <span className="badge">Add</span>
          </summary>
          <div className="disclosure-body">
            <form onSubmit={handleCreate}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="m-veh">Vehicle</label>
                  <SelectMenu
                    id="m-veh"
                    required
                    value={vehicleId}
                    onChange={setVehicleId}
                    options={vehicles.map((v) => ({
                      value: v.id,
                      label: `${v.registration_number} - ${v.make} ${v.model}`,
                    }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="m-type">Work Type</label>
                  <SelectMenu
                    id="m-type"
                    value={workType}
                    onChange={setWorkType}
                    options={[
                      { value: "routine_service", label: "Routine Service" },
                      { value: "repair", label: "Repair" },
                      { value: "tyres", label: "Tyres" },
                      { value: "battery", label: "Battery" },
                      { value: "car_wash", label: "Car Wash & Cleaning" },
                      { value: "tolls_parking", label: "Tolls & Parking" },
                      { value: "lubricants_fluids", label: "Lubricants & Fluids" },
                      { value: "spare_parts", label: "Spare Parts" },
                      { value: "daily_expense", label: "Other Daily Expense" },
                      { value: "other", label: "Other" },
                    ]}
                  />
                </div>
                <div className="field">
                  <label htmlFor="m-cost">Cost (GHS)</label>
                  <input id="m-cost" type="number" step="0.01" required value={cost} onChange={(e) => setCost(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="m-odo">Odometer (km)</label>
                  <input id="m-odo" type="number" step="0.1" value={odometerKm} onChange={(e) => setOdometerKm(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="m-shop">Workshop</label>
                  <input id="m-shop" value={workshopName} onChange={(e) => setWorkshopName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="m-parts">Parts Replaced</label>
                  <input id="m-parts" value={partsReplaced} onChange={(e) => setPartsReplaced(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="m-next-date">Next Service Due Date</label>
                  <DatePicker
                    id="m-next-date"
                    value={nextServiceDate}
                    onChange={setNextServiceDate}
                    placeholder="Select service date"
                  />
                </div>
                <div className="field">
                  <label htmlFor="m-next-km">Next Service Due (km)</label>
                  <input id="m-next-km" type="number" step="0.1" value={nextServiceKm} onChange={(e) => setNextServiceKm(e.target.value)} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="m-desc">Description</label>
                <input id="m-desc" required value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              {error && <p className="error">{error}</p>}
              <button className="btn" type="submit" disabled={saving || vehicles.length === 0}>
                {saving ? "Saving..." : "Save and approve"}
              </button>
            </form>
          </div>
        </details>
      )}

      <div className="card">
        <div className="filter-bar">
          <h2 style={{ margin: 0 }}>Vehicle Expenses, Maintenance &amp; Issue Log ({filteredEntries.length})</h2>
          <input
            type="search"
            className="search-input"
            placeholder="Search plate, driver, vendor, description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-bar" style={{ marginBottom: 14 }}>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {(
              [
                ["all", `All types (${entries.length})`],
                ["daily_expenses", `Daily expenses (${counts.daily})`],
                ["workshop", `Workshop (${counts.workshop})`],
                ["faults", `Fault reports (${counts.faults})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`nav-pill ${categoryFilter === key ? "nav-pill-active" : ""}`}
                onClick={() => setCategoryFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {(
              [
                ["all", "Any status"],
                ["pending", `Pending (${counts.pending})`],
                ["approved", "Approved"],
                ["rejected", "Rejected"],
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
        </div>

        {error && <p className="error">{error}</p>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Vehicle / Type</th>
                <th>Description &amp; Workshop</th>
                <th>Cost &amp; Next Due</th>
                <th>Status</th>
                {canManage && <th>Review</th>}
              </tr>
            </thead>
            <tbody>
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="muted">
                    {entries.length === 0
                      ? "No expense or maintenance records yet."
                      : "No records match the current filters."}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <strong>{entry.vehicle_registration}</strong>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        {entry.work_type.replaceAll("_", " ")} &middot; {entry.department_name}
                      </div>
                      {entry.reported_by_name && (
                        <div className="muted" style={{ fontSize: "0.76rem" }}>
                          Reported by {entry.reported_by_name}
                        </div>
                      )}
                    </td>
                    <td>
                      {entry.description}
                      {(entry.workshop_name || entry.parts_replaced) && (
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {entry.workshop_name || "No workshop"}{" "}
                          {entry.parts_replaced ? `· Items: ${entry.parts_replaced}` : ""}
                        </div>
                      )}
                      {entry.receipt_photo_key && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "4px 9px", fontSize: "0.74rem", marginTop: 6 }}
                          onClick={() =>
                            setReceiptPreview({
                              url: `/api/v1/media/${entry.receipt_photo_key}`,
                              title: `Receipt · ${entry.vehicle_registration} (${entry.work_type.replaceAll("_", " ")})`,
                            })
                          }
                        >
                          <Eye size={13} />
                          <span>View receipt</span>
                        </button>
                      )}
                    </td>
                    <td className="num">
                      GHS {entry.cost}
                      {entry.next_service_due_date_set && (
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          Next due: {entry.next_service_due_date_set}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          entry.approval_status === "approved"
                            ? "badge"
                            : entry.approval_status === "submitted"
                              ? "badge badge-muted"
                              : entry.approval_status === "rejected"
                                ? "badge badge-danger"
                                : "badge badge-warn"
                        }
                      >
                        {entry.approval_status.replaceAll("_", " ")}
                      </span>
                      {entry.review_note && (
                        <div className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
                          {entry.review_note}
                        </div>
                      )}
                    </td>
                    {canManage && (
                      <td>
                        {entry.approval_status === "submitted" || entry.approval_status === "needs_correction" ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 210 }}>
                            <input
                              style={{ padding: "6px 9px", border: "1px solid var(--border-strong)", borderRadius: 8 }}
                              aria-label="Review note"
                              placeholder="Review note (required for reject/fix)"
                              value={notes[entry.id] || ""}
                              onChange={(e) => setNotes((prev) => ({ ...prev, [entry.id]: e.target.value }))}
                            />
                            <div>
                              <DropdownMenu
                                ariaLabel={`Review actions for ${entry.vehicle_registration}`}
                                disabled={busyId === entry.id}
                                options={[
                                  {
                                    label: "Approve entry",
                                    Icon: <CheckCircle2 size={15} />,
                                    onClick: () => {
                                      void handleReview(entry.id, "approved");
                                    },
                                  },
                                  {
                                    label: "Request fix",
                                    Icon: <Wrench size={15} />,
                                    onClick: () => {
                                      void handleReview(entry.id, "needs_correction");
                                    },
                                  },
                                  {
                                    label: "Reject entry",
                                    Icon: <XCircle size={15} />,
                                    tone: "danger",
                                    onClick: () => {
                                      void handleReview(entry.id, "rejected");
                                    },
                                  },
                                ]}
                              >
                                {busyId === entry.id ? "Saving..." : "Review"}
                              </DropdownMenu>
                            </div>
                          </div>
                        ) : (
                          <span className="muted">Finalized</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReceiptModal
        url={receiptPreview?.url ?? null}
        title={receiptPreview?.title ?? "Receipt"}
        onClose={() => setReceiptPreview(null)}
      />
    </>
  );
}
