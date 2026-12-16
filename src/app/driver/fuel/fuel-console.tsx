"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye } from "lucide-react";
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
  tank_capacity_litres: string;
}

interface FuelEntryItem {
  id: string;
  vehicle_registration: string;
  original_quantity: string;
  original_unit: string;
  litres_normalized: string;
  cost_per_litre: string;
  total_cost: string;
  is_full_tank: boolean;
  fuel_station: string;
  receipt_or_coupon_no: string | null;
  odometer_km: string;
  receipt_photo_key: string | null;
  approval_status: string;
  review_note: string | null;
  computed_km_per_litre: string | null;
  client_occurred_at: string;
}

interface AnomalyItem {
  id: string;
  vehicle_registration: string;
  flag_type: string;
  severity: string;
  driver_explanation: string | null;
  status: string;
  created_at: string;
}

const UNIT_FACTORS: Record<string, number> = {
  litres: 1,
  imperial_gallons: 4.54609,
  us_gallons: 3.78541,
};

export function FuelConsole() {
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [entries, setEntries] = useState<FuelEntryItem[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<"litres" | "imperial_gallons" | "us_gallons">("litres");
  const [costPerLitre, setCostPerLitre] = useState("");
  const [isFullTank, setIsFullTank] = useState(true);
  const [station, setStation] = useState("");
  const [receiptNo, setReceiptNo] = useState("");
  const [odometerKm, setOdometerKm] = useState("");
  const [receiptPhotoKey, setReceiptPhotoKey] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{ url: string; title: string } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editOdo, setEditOdo] = useState("");
  const [explanationDrafts, setExplanationDrafts] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bootRes, fuelRes, anomRes] = await Promise.all([
        fetch("/api/v1/driver/bootstrap"),
        fetch("/api/v1/fuel"),
        fetch("/api/v1/anomalies?status=open"),
      ]);
      if (bootRes.ok) {
        const boot = await bootRes.json();
        setVehicles(boot.available_vehicles || []);
        if (boot.assigned_vehicle) {
          setVehicleId((prev) => prev || boot.assigned_vehicle.id);
          setOdometerKm((prev) => prev || boot.assigned_vehicle.current_odometer_km);
        }
      }
      if (fuelRes.ok) {
        const f = await fuelRes.json();
        setEntries(f.fuel_entries || []);
      }
      if (anomRes.ok) {
        const a = await anomRes.json();
        setAnomalies(a.anomalies || []);
      }
    } catch {
      setError("Offline or network error while loading fuel history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const normalizedLitres =
    quantity && Number(quantity) > 0 ? Number((Number(quantity) * UNIT_FACTORS[unit]).toFixed(2)) : 0;
  const computedTotal =
    normalizedLitres > 0 && costPerLitre && Number(costPerLitre) >= 0
      ? Number((normalizedLitres * Number(costPerLitre)).toFixed(2))
      : 0;

  async function handleReceiptFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file, { maxWidth: 1200, quality: 0.75 });
      const fd = new FormData();
      fd.append("file", new File([compressed.blob], "receipt.jpg", { type: compressed.mimeType }));
      fd.append("purpose", "fuel_receipt");

      const res = await fetch("/api/v1/media/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not upload receipt photo.");
        return;
      }
      setReceiptPhotoKey(json.object_key);
      setNotice(`Receipt photo compressed (${Math.round(compressed.byteSize / 1024)} KB) and uploaded.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process receipt photo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmitFuel(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const key = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const payload = {
      idempotency_key: key,
      vehicle_id: vehicleId,
      original_quantity: Number(quantity),
      original_unit: unit,
      cost_per_litre: Number(costPerLitre),
      total_cost: computedTotal,
      is_full_tank: isFullTank,
      fuel_station: station,
      receipt_or_coupon_no: receiptNo || null,
      odometer_km: Number(odometerKm),
      receipt_photo_key: receiptPhotoKey,
      client_occurred_at: nowIso,
    };

    try {
      if (!navigator.onLine) {
        await enqueueOfflineMutation("FUEL_CREATE", payload, { idempotencyKey: key, clientOccurredAt: nowIso });
        setNotice("Fuel entry saved offline and queued for sync.");
        setQuantity("");
        setReceiptNo("");
        setReceiptPhotoKey(null);
        return;
      }

      const res = await fetch("/api/v1/fuel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not record fuel entry.");
        return;
      }

      setQuantity("");
      setReceiptNo("");
      setReceiptPhotoKey(null);
      const kmL = json.fuel_entry?.computed_km_per_litre;
      const flags = json.anomalies?.length || 0;
      setNotice(
        `Fuel recorded (${json.fuel_entry.litres_normalized} L${kmL ? ` · ${kmL} km/L` : ""})${
          flags > 0 ? ` (${flags} review flag(s) raised; you can add an explanation below).` : "."
        }`
      );
      await loadData();
    } catch {
      await enqueueOfflineMutation("FUEL_CREATE", payload, { idempotencyKey: key, clientOccurredAt: nowIso });
      setNotice("Connection dropped. Fuel entry saved offline and queued for sync.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResubmitCorrection(id: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/fuel/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          original_quantity: Number(editQty),
          odometer_km: Number(editOdo),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not resubmit correction.");
        return;
      }
      setEditingId(null);
      setNotice("Correction submitted back for Fleet Officer approval.");
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function handleExplainAnomaly(id: string) {
    const text = explanationDrafts[id]?.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/anomalies/${id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driver_explanation: text }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not save explanation.");
        return;
      }
      setNotice("Explanation saved for Fleet Officer review.");
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="card muted">Loading fuel workspace...</div>;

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
        <h2 style={{ marginTop: 0 }}>Record Fuel Purchase</h2>
        {vehicles.length === 0 ? (
          <p className="muted">No vehicles available. Ask the Fleet Officer to assign a vehicle.</p>
        ) : (
          <form onSubmit={handleSubmitFuel}>
            <div className="field">
              <label htmlFor="f-veh">Vehicle</label>
              <SelectMenu
                id="f-veh"
                required
                value={vehicleId}
                onChange={(val) => {
                  setVehicleId(val);
                  const v = vehicles.find((x) => x.id === val);
                  if (v) setOdometerKm(v.current_odometer_km);
                }}
                options={vehicles.map((v) => ({
                  value: v.id,
                  label: `${v.registration_number} - ${v.make} ${v.model} (Tank: ${v.tank_capacity_litres} L)`,
                }))}
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="f-qty">Quantity Bought</label>
                <input
                  id="f-qty"
                  type="number"
                  step="0.01"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="f-unit">Unit</label>
                <SelectMenu
                  id="f-unit"
                  value={unit}
                  onChange={(val) => setUnit(val as "litres" | "imperial_gallons" | "us_gallons")}
                  options={[
                    { value: "litres", label: "Litres" },
                    { value: "imperial_gallons", label: "Imperial Gallons (4.546 L)" },
                    { value: "us_gallons", label: "US Gallons (3.785 L)" },
                  ]}
                />
              </div>
              <div className="field">
                <label htmlFor="f-cpl">Cost per Litre (GHS)</label>
                <input
                  id="f-cpl"
                  type="number"
                  step="0.01"
                  required
                  value={costPerLitre}
                  onChange={(e) => setCostPerLitre(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="f-odo">Odometer Reading (km)</label>
                <input
                  id="f-odo"
                  type="number"
                  step="0.1"
                  required
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                />
              </div>
            </div>

            <div className="gps-box">
              <strong>
                Normalized: {normalizedLitres} L &middot; Estimated Total: GHS {computedTotal.toFixed(2)}
              </strong>
              <div className="checklist-toggle" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className={`toggle-btn ${isFullTank ? "active-ok" : ""}`}
                  onClick={() => setIsFullTank(true)}
                >
                  Full Tank
                </button>
                <button
                  type="button"
                  className={`toggle-btn ${!isFullTank ? "active-ok" : ""}`}
                  onClick={() => setIsFullTank(false)}
                >
                  Partial Fill
                </button>
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="f-station">Fuel Station</label>
                <input
                  id="f-station"
                  required
                  placeholder="e.g., GOIL Ho Main"
                  value={station}
                  onChange={(e) => setStation(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="f-rcpt">Receipt / Coupon No. (optional)</label>
                <input id="f-rcpt" value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="f-photo">Receipt Photo (optional, auto-compressed)</label>
              <input
                id="f-photo"
                type="file"
                accept="image/jpeg,image/webp,image/png"
                disabled={uploading}
                onChange={handleReceiptFileChange}
              />
              {receiptPhotoKey && (
                <div className="muted" style={{ marginTop: 4 }}>
                  Attached private photo (ready to submit).
                </div>
              )}
            </div>

            <button className="btn btn-lg" type="submit" disabled={busy || uploading}>
              {busy ? "Saving..." : "Submit Fuel Purchase"}
            </button>
          </form>
        )}
      </div>

      {anomalies.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Review Flags ({anomalies.length})</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            A flag asks for a review. Add a short note to explain unusual readings.
          </p>
          {anomalies.map((a) => (
            <div key={a.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
              <div>
                <span className="badge badge-warn">{a.flag_type.replaceAll("_", " ")}</span>{" "}
                <strong>{a.vehicle_registration}</strong>
              </div>
              {a.driver_explanation ? (
                <p className="muted" style={{ margin: "6px 0 0" }}>
                  Your note: {a.driver_explanation}
                </p>
              ) : (
                <div className="row" style={{ marginTop: 8 }}>
                  <input
                    style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 8 }}
                    placeholder="Add short explanation..."
                    value={explanationDrafts[a.id] || ""}
                    onChange={(e) => setExplanationDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))}
                  />
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => handleExplainAnomaly(a.id)}
                  >
                    Save Note
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Your Recent Fuel Entries ({entries.length})</h2>
        {entries.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No fuel purchases recorded yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vehicle / Station</th>
                  <th>Volume &amp; Cost</th>
                  <th>km/L</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <strong>{entry.vehicle_registration}</strong>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        {entry.fuel_station} &middot; {entry.odometer_km} km
                      </div>
                      {entry.receipt_photo_key && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "0.74rem", marginTop: 6 }}
                          onClick={() =>
                            setReceiptPreview({
                              url: `/api/v1/media/${entry.receipt_photo_key}`,
                              title: `Fuel receipt · ${entry.vehicle_registration} (${entry.fuel_station})`,
                            })
                          }
                        >
                          <Eye size={13} />
                          <span>View receipt</span>
                        </button>
                      )}
                    </td>
                    <td>
                      {entry.litres_normalized} L ({entry.is_full_tank ? "Full" : "Partial"})
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        GHS {entry.total_cost}
                      </div>
                    </td>
                    <td>{entry.computed_km_per_litre ? `${entry.computed_km_per_litre}` : "-"}</td>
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
                      {entry.review_note && (
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          Note: {entry.review_note}
                        </div>
                      )}
                      {entry.approval_status === "needs_correction" && (
                        <div style={{ marginTop: 6 }}>
                          {editingId === entry.id ? (
                            <div className="row">
                              <input
                                type="number"
                                step="0.01"
                                style={{ width: 80, padding: 4 }}
                                value={editQty}
                                onChange={(e) => setEditQty(e.target.value)}
                                placeholder="Qty"
                              />
                              <input
                                type="number"
                                step="0.1"
                                style={{ width: 90, padding: 4 }}
                                value={editOdo}
                                onChange={(e) => setEditOdo(e.target.value)}
                                placeholder="Odo"
                              />
                              <button
                                className="btn"
                                style={{ padding: "4px 8px", fontSize: "0.78rem" }}
                                type="button"
                                disabled={busy}
                                onClick={() => handleResubmitCorrection(entry.id)}
                              >
                                Resubmit
                              </button>
                            </div>
                          ) : (
                            <button
                              className="btn btn-secondary"
                              style={{ padding: "4px 8px", fontSize: "0.78rem" }}
                              type="button"
                              onClick={() => {
                                setEditingId(entry.id);
                                setEditQty(entry.original_quantity);
                                setEditOdo(entry.odometer_km);
                              }}
                            >
                              Correct &amp; Resubmit
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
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
