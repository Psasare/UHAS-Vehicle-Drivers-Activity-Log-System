"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Wrench, XCircle } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";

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
        <h2 style={{ marginTop: 0 }}>Vehicle Expenses, Maintenance &amp; Issue Log ({entries.length})</h2>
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
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="muted">
                    No maintenance records yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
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
                          {entry.workshop_name || "No workshop"} {entry.parts_replaced ? `· Items: ${entry.parts_replaced}` : ""}
                        </div>
                      )}
                      {entry.receipt_photo_key && (
                        <a
                          href={`/api/v1/media/${entry.receipt_photo_key}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: "0.78rem" }}
                        >
                          Open receipt photo
                        </a>
                      )}
                    </td>
                    <td>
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
                              style={{ padding: "5px 8px", border: "1px solid var(--border)", borderRadius: 6 }}
                              aria-label="Review note"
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
    </>
  );
}
