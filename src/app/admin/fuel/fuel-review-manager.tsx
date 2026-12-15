"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Wrench, XCircle } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";

export interface AdminFuelEntry {
  id: string;
  driver_name: string;
  vehicle_registration: string;
  department_name: string;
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

export function FuelReviewManager({
  initialEntries,
  canManage,
}: {
  initialEntries: AdminFuelEntry[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleReview(id: string, decision: "approved" | "needs_correction" | "rejected") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/fuel/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          review_note: notes[id] || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not update fuel entry status.");
        return;
      }
      const listRes = await fetch("/api/v1/fuel");
      if (listRes.ok) {
        const listJson = await listRes.json();
        setEntries(listJson.fuel_entries);
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Fuel Entries &amp; Approvals ({entries.length})</h2>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Vehicle &amp; Driver</th>
              <th>Volume &amp; Cost</th>
              <th>Odometer / km/L</th>
              <th>Status</th>
              {canManage && <th>Review</th>}
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 5 : 4} className="muted">
                  No fuel entries submitted yet.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <strong>{entry.vehicle_registration}</strong> &middot; {entry.driver_name}
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      {entry.department_name} &middot; {entry.fuel_station}
                    </div>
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
                    {entry.litres_normalized} L ({entry.is_full_tank ? "Full" : "Partial"})
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      GHS {entry.total_cost} ({entry.original_quantity} {entry.original_unit})
                    </div>
                  </td>
                  <td>
                    {entry.odometer_km} km
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      {entry.computed_km_per_litre ? `${entry.computed_km_per_litre} km/L` : "-"}
                    </div>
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
                      {entry.approval_status}
                    </span>
                    {entry.review_note && (
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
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
  );
}
