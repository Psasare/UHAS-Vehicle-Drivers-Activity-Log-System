"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { Eye, Pencil, X } from "lucide-react";
import { compressImageFile } from "@/lib/offline/image-compress";
import { enqueueOfflineMutation } from "@/lib/offline/sync-client";
import { SelectMenu } from "@/components/ui/select-menu";
import { ReceiptModal } from "@/components/receipt-modal";

interface VehicleOption {
  id: string;
  registration_number: string;
  make: string;
  model: string;
  current_odometer_km: string;
}

interface ExpenseEntry {
  id: string;
  vehicle_registration: string;
  work_type: string;
  description: string;
  parts_replaced: string | null;
  workshop_name: string | null;
  cost: string;
  odometer_km: string | null;
  receipt_photo_key: string | null;
  approval_status: string;
  review_note: string | null;
  client_occurred_at: string;
}

const EXPENSE_CATEGORIES = [
  { value: "car_wash", label: "Car wash & cleaning" },
  { value: "tolls_parking", label: "Tolls & parking" },
  { value: "tyres", label: "Tyres & puncture repair" },
  { value: "lubricants_fluids", label: "Engine oil, coolant & fluids" },
  { value: "spare_parts", label: "Spare parts & bulbs" },
  { value: "repair", label: "Minor repair / workshop" },
  { value: "battery", label: "Battery & electrical" },
  { value: "daily_expense", label: "Other daily vehicle expense" },
  { value: "driver_issue_report", label: "Vehicle fault / mechanical issue (no cost)" },
];

export function ExpensesConsole() {
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState("");
  const [workType, setWorkType] = useState("car_wash");
  const [cost, setCost] = useState("");
  const [vendor, setVendor] = useState("");
  const [parts, setParts] = useState("");
  const [description, setDescription] = useState("");
  const [odometerKm, setOdometerKm] = useState("");
  const [receiptPhotoKey, setReceiptPhotoKey] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{ url: string; title: string } | null>(null);

  // Edit & resubmit state for entries returned as needs_correction
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWorkType, setEditWorkType] = useState("car_wash");
  const [editCost, setEditCost] = useState("");
  const [editVendor, setEditVendor] = useState("");
  const [editParts, setEditParts] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editOdo, setEditOdo] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  function startCorrection(entry: ExpenseEntry) {
    setError(null);
    setNotice(null);
    if (editingId === entry.id) {
      setEditingId(null);
      return;
    }
    setEditingId(entry.id);
    setEditWorkType(entry.work_type);
    setEditCost(entry.cost);
    setEditVendor(entry.workshop_name || "");
    setEditParts(entry.parts_replaced || "");
    setEditDesc(entry.description);
    setEditOdo(entry.odometer_km || "");
  }

  async function handleResubmitExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/maintenance/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          work_type: editWorkType,
          cost: editWorkType === "driver_issue_report" ? 0 : Number(editCost || 0),
          workshop_name: editVendor.trim() || null,
          parts_replaced: editParts.trim() || null,
          description: editDesc.trim(),
          odometer_km: editOdo ? Number(editOdo) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not resubmit expense correction.");
        return;
      }
      setEditingId(null);
      setNotice("Expense updated and resubmitted for approval.");
      await loadData();
    } finally {
      setSavingEdit(false);
    }
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bootRes, listRes] = await Promise.all([
        fetch("/api/v1/driver/bootstrap"),
        fetch("/api/v1/maintenance"),
      ]);
      if (bootRes.ok) {
        const boot = await bootRes.json();
        setVehicles(boot.available_vehicles || []);
        if (boot.assigned_vehicle) {
          setVehicleId((prev) => prev || boot.assigned_vehicle.id);
          setOdometerKm((prev) => prev || boot.assigned_vehicle.current_odometer_km);
        }
      }
      if (listRes.ok) {
        const json = await listRes.json();
        setEntries(json.maintenance_entries || []);
      }
    } catch {
      setError("Offline or network error while loading your vehicle expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleReceiptChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file, { maxWidth: 1200, quality: 0.75 });
      const fd = new FormData();
      fd.append("file", new File([compressed.blob], "expense-receipt.jpg", { type: compressed.mimeType }));
      fd.append("purpose", "expense_receipt");

      const res = await fetch("/api/v1/media/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not upload receipt photo.");
        return;
      }
      setReceiptPhotoKey(json.object_key);
      setNotice(`Receipt photo compressed (${Math.round(compressed.byteSize / 1024)} KB) and attached.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process receipt photo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const key = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const numericCost = workType === "driver_issue_report" ? 0 : Number(cost || 0);
    const payload = {
      idempotency_key: key,
      vehicle_id: vehicleId,
      work_type: workType,
      description,
      parts_replaced: parts || null,
      workshop_name: vendor || null,
      cost: numericCost,
      odometer_km: odometerKm ? Number(odometerKm) : null,
      receipt_photo_key: receiptPhotoKey,
      client_occurred_at: nowIso,
    };

    try {
      if (!navigator.onLine) {
        await enqueueOfflineMutation("EXPENSE_CREATE", payload, { idempotencyKey: key, clientOccurredAt: nowIso });
        setNotice("Vehicle expense saved offline and queued for sync.");
        setDescription("");
        setCost("");
        setVendor("");
        setParts("");
        setReceiptPhotoKey(null);
        return;
      }

      const res = await fetch("/api/v1/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not save vehicle expense.");
        return;
      }

      setDescription("");
      setCost("");
      setVendor("");
      setParts("");
      setReceiptPhotoKey(null);
      setNotice("Vehicle expense recorded and sent to the Fleet Officer for review.");
      await loadData();
    } catch {
      await enqueueOfflineMutation("EXPENSE_CREATE", payload, { idempotencyKey: key, clientOccurredAt: nowIso });
      setNotice("Connection dropped. Vehicle expense saved offline for sync.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="card muted">Loading vehicle expense log...</div>;

  return (
    <>
      {error && (
        <div className="card status-banner-error">
          <p className="error" style={{ margin: 0 }}>
            {error}
          </p>
        </div>
      )}
      {notice && (
        <div className="card status-banner-ok">
          <p style={{ margin: 0, color: "var(--uhas-forest-900)", fontWeight: 600 }}>{notice}</p>
        </div>
      )}

      <div className="card">
        <h2>Log daily vehicle expense or issue</h2>
        {vehicles.length === 0 ? (
          <p className="muted">No vehicle is assigned to your account or department yet.</p>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="ex-veh">Assigned vehicle</label>
              <SelectMenu
                id="ex-veh"
                required
                value={vehicleId}
                onChange={(val) => {
                  setVehicleId(val);
                  const v = vehicles.find((x) => x.id === val);
                  if (v) setOdometerKm(v.current_odometer_km);
                }}
                options={vehicles.map((v) => ({
                  value: v.id,
                  label: `${v.registration_number} - ${v.make} ${v.model}`,
                }))}
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="ex-type">Category</label>
                <SelectMenu
                  id="ex-type"
                  value={workType}
                  onChange={setWorkType}
                  options={EXPENSE_CATEGORIES.map((c) => ({
                    value: c.value,
                    label: c.label,
                  }))}
                />
              </div>
              {workType !== "driver_issue_report" && (
                <div className="field">
                  <label htmlFor="ex-cost">Amount spent (GHS)</label>
                  <input
                    id="ex-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="0.00"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="ex-vendor">Vendor / Workshop / Location</label>
                <input
                  id="ex-vendor"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ex-odo">Odometer reading (km)</label>
                <input
                  id="ex-odo"
                  type="number"
                  step="0.1"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="ex-desc">What was paid for or observed</label>
              <input
                id="ex-desc"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ex-parts">Parts or items bought</label>
              <input
                id="ex-parts"
                value={parts}
                onChange={(e) => setParts(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ex-photo">Receipt photo (optional, auto-compressed)</label>
              <input
                id="ex-photo"
                type="file"
                accept="image/jpeg,image/webp,image/png"
                disabled={uploading}
                onChange={handleReceiptChange}
              />
              {receiptPhotoKey && (
                <div className="muted" style={{ marginTop: 4 }}>
                  Receipt photo attached.
                </div>
              )}
            </div>

            <button className="btn btn-lg" type="submit" disabled={busy || uploading}>
              {busy ? "Saving..." : "Save expense log"}
            </button>
          </form>
        )}
      </div>

      <div className="card">
        <h2>Your logged vehicle expenses ({entries.length})</h2>
        {entries.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No vehicle expenses logged yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vehicle &amp; Category</th>
                  <th>Details</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <Fragment key={entry.id}>
                    <tr>
                      <td>
                        <strong>{entry.vehicle_registration}</strong>
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {entry.work_type.replaceAll("_", " ")}
                        </div>
                      </td>
                      <td>
                        {entry.description}
                        {entry.workshop_name && (
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {entry.workshop_name}
                          </div>
                        )}
                        {entry.receipt_photo_key && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "4px 8px", fontSize: "0.74rem", marginTop: 6 }}
                            onClick={() =>
                              setReceiptPreview({
                                url: `/api/v1/media/${entry.receipt_photo_key}`,
                                title: `Expense receipt · ${entry.vehicle_registration}`,
                              })
                            }
                          >
                            <Eye size={13} />
                            <span>View receipt</span>
                          </button>
                        )}
                      </td>
                      <td className="num">GHS {entry.cost}</td>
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
                            Reviewer note: {entry.review_note}
                          </div>
                        )}
                        {entry.approval_status === "needs_correction" && (
                          <div style={{ marginTop: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "5px 9px", fontSize: "0.76rem" }}
                              onClick={() => startCorrection(entry)}
                            >
                              {editingId === entry.id ? <X size={13} /> : <Pencil size={13} />}
                              <span>{editingId === entry.id ? "Cancel" : "Correct & Resubmit"}</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    {editingId === entry.id && (
                      <tr>
                        <td colSpan={4} style={{ background: "#f7faf8", padding: "16px 18px" }}>
                          <form onSubmit={handleResubmitExpense}>
                            <div className="form-grid-3" style={{ marginBottom: 12 }}>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ee-type-${entry.id}`}>Category</label>
                                <SelectMenu
                                  id={`ee-type-${entry.id}`}
                                  value={editWorkType}
                                  onChange={setEditWorkType}
                                  options={EXPENSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                                />
                              </div>
                              {editWorkType !== "driver_issue_report" && (
                                <div className="field" style={{ marginBottom: 0 }}>
                                  <label htmlFor={`ee-cost-${entry.id}`}>Amount (GHS)</label>
                                  <input
                                    id={`ee-cost-${entry.id}`}
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    required
                                    value={editCost}
                                    onChange={(e) => setEditCost(e.target.value)}
                                  />
                                </div>
                              )}
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ee-vendor-${entry.id}`}>Vendor / Workshop</label>
                                <input
                                  id={`ee-vendor-${entry.id}`}
                                  value={editVendor}
                                  onChange={(e) => setEditVendor(e.target.value)}
                                />
                              </div>
                              <div className="field" style={{ marginBottom: 0 }}>
                                <label htmlFor={`ee-odo-${entry.id}`}>Odometer (km)</label>
                                <input
                                  id={`ee-odo-${entry.id}`}
                                  type="number"
                                  step="0.1"
                                  value={editOdo}
                                  onChange={(e) => setEditOdo(e.target.value)}
                                />
                              </div>
                              <div className="field" style={{ marginBottom: 0, gridColumn: "span 2" }}>
                                <label htmlFor={`ee-desc-${entry.id}`}>Description</label>
                                <input
                                  id={`ee-desc-${entry.id}`}
                                  required
                                  value={editDesc}
                                  onChange={(e) => setEditDesc(e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="row" style={{ gap: 8 }}>
                              <button type="submit" className="btn" disabled={savingEdit}>
                                {savingEdit ? "Resubmitting..." : "Save & Resubmit"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setEditingId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ReceiptModal
        url={receiptPreview?.url ?? null}
        title={receiptPreview?.title ?? "Receipt"}
        onClose={() => setReceiptPreview(null)}
      />
    </>
  );
}
