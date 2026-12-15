"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, Wrench, XCircle } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { ReceiptModal } from "@/components/receipt-modal";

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
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{ url: string; title: string } | null>(null);

  async function handleReview(id: string, decision: "approved" | "needs_correction" | "rejected") {
    const noteText = (notes[id] || "").trim();
    if ((decision === "needs_correction" || decision === "rejected") && !noteText) {
      setError("Enter a review note before requesting a correction or rejecting a fuel entry.");
      return;
    }

    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/fuel/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          review_note: noteText || null,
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

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const e of entries) {
      if (e.approval_status === "submitted" || e.approval_status === "needs_correction") pending += 1;
      else if (e.approval_status === "approved") approved += 1;
      else if (e.approval_status === "rejected") rejected += 1;
    }
    return { pending, approved, rejected };
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (statusFilter === "pending" && e.approval_status !== "submitted" && e.approval_status !== "needs_correction") {
        return false;
      }
      if (statusFilter === "approved" && e.approval_status !== "approved") return false;
      if (statusFilter === "rejected" && e.approval_status !== "rejected") return false;
      if (!q) return true;
      return [
        e.vehicle_registration,
        e.driver_name,
        e.department_name,
        e.fuel_station,
        e.receipt_or_coupon_no,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [entries, statusFilter, search]);

  return (
    <div className="card">
      <div className="filter-bar">
        <h2 style={{ margin: 0 }}>Fuel Entries &amp; Approvals ({filtered.length})</h2>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input
            type="search"
            className="search-input"
            placeholder="Search plate, driver, station, coupon..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {(
            [
              ["all", `All (${entries.length})`],
              ["pending", `Pending (${counts.pending})`],
              ["approved", `Approved (${counts.approved})`],
              ["rejected", `Rejected (${counts.rejected})`],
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
              <th>Vehicle &amp; Driver</th>
              <th>Volume &amp; Cost</th>
              <th>Odometer / km/L</th>
              <th>Status</th>
              {canManage && <th>Review</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 5 : 4} className="muted">
                  {entries.length === 0 ? "No fuel entries submitted yet." : "No fuel entries match your filter."}
                </td>
              </tr>
            ) : (
              filtered.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <strong>{entry.vehicle_registration}</strong> &middot; {entry.driver_name}
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      {entry.department_name} &middot; {entry.fuel_station}
                      {entry.receipt_or_coupon_no ? ` · #${entry.receipt_or_coupon_no}` : ""}
                    </div>
                    {entry.receipt_photo_key && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "4px 9px", fontSize: "0.74rem", marginTop: 6 }}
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
                      GHS {entry.total_cost} ({entry.original_quantity} {entry.original_unit})
                    </div>
                  </td>
                  <td className="num">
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
                            : entry.approval_status === "rejected"
                              ? "badge badge-danger"
                              : "badge badge-warn"
                      }
                    >
                      {entry.approval_status.replaceAll("_", " ")}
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
                            style={{ padding: "6px 9px", border: "1px solid var(--border-strong)", borderRadius: 8 }}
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

      <ReceiptModal
        url={receiptPreview?.url ?? null}
        title={receiptPreview?.title ?? "Receipt"}
        onClose={() => setReceiptPreview(null)}
      />
    </div>
  );
}
