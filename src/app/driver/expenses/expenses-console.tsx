"use client";

import { useCallback, useEffect, useState } from "react";
import { compressImageFile } from "@/lib/offline/image-compress";
import { enqueueOfflineMutation } from "@/lib/offline/sync-client";
import { SelectMenu } from "@/components/ui/select-menu";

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
                  placeholder="e.g., Ho Vulcanizer, Washing Bay, Toll Gate"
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
                placeholder="e.g., Rear left tyre puncture patched and balanced"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ex-parts">Parts or items bought (optional)</label>
              <input
                id="ex-parts"
                placeholder="e.g., 1L 5W-30 engine oil, headlamp bulb"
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
                  <tr key={entry.id}>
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
                        <a
                          href={`/api/v1/media/${entry.receipt_photo_key}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: "0.78rem" }}
                        >
                          View receipt
                        </a>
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
                              : "badge badge-warn"
                        }
                      >
                        {entry.approval_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
