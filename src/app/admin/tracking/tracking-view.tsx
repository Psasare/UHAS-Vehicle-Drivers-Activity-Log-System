"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, MapPin } from "lucide-react";
import { DropdownMenu, type DropdownMenuOption } from "@/components/ui/dropdown-menu";
import { GoogleMapCanvas, type MapMarkerItem, type MapRouteLine } from "@/components/google-map-canvas";
import {
  buildGoogleMapsPinUrl,
  buildGoogleMapsRouteUrl,
  isValidLatLng,
  UHAS_DEFAULT_CENTER,
  type LatLngPoint,
} from "@/lib/google-maps";
import type { TrackedTripRow } from "@/app/api/v1/tracking/route";

export interface TrackingLocationItem {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}

function getTripPathPoints(trip: TrackedTripRow): LatLngPoint[] {
  const pts: LatLngPoint[] = [];
  if (trip.start_lat !== null && trip.start_lng !== null && isValidLatLng(trip.start_lat, trip.start_lng)) {
    pts.push({ lat: trip.start_lat, lng: trip.start_lng });
  }
  for (const bc of trip.breadcrumbs) {
    if (isValidLatLng(bc.lat, bc.lng)) {
      pts.push({ lat: bc.lat, lng: bc.lng });
    }
  }
  if (trip.end_lat !== null && trip.end_lng !== null && isValidLatLng(trip.end_lat, trip.end_lng)) {
    pts.push({ lat: trip.end_lat, lng: trip.end_lng });
  }
  return pts;
}

function getTripGoogleMapsHref(trip: TrackedTripRow): string | null {
  const pts = getTripPathPoints(trip);
  if (pts.length === 0) return null;
  if (pts.length === 1) return buildGoogleMapsPinUrl(pts[0].lat, pts[0].lng);
  return buildGoogleMapsRouteUrl(pts[0], pts[pts.length - 1], pts.slice(1, -1));
}

export function TrackingView({
  initialLocations,
  initialTrips,
  initialSelectedTripId = null,
}: {
  initialLocations: TrackingLocationItem[];
  initialTrips: TrackedTripRow[];
  initialSelectedTripId?: string | null;
}) {
  const [locations, setLocations] = useState(initialLocations);
  const [trips, setTrips] = useState(initialTrips);
  const [statusFilter, setStatusFilter] = useState<"all" | "in_progress" | "completed">("all");
  const [search, setSearch] = useState("");
  const [selectedTripId, setSelectedTripId] = useState<string | null>(() => {
    if (initialSelectedTripId && initialTrips.some((t) => t.id === initialSelectedTripId)) {
      return initialSelectedTripId;
    }
    return initialTrips[0]?.id ?? null;
  });
  const [showCampusPins, setShowCampusPins] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh(nextFilter = statusFilter) {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/v1/tracking?status=${nextFilter}`);
      if (res.ok) {
        const data = await res.json();
        setLocations(data.locations);
        setTrips(data.trips);
        if (data.trips.length > 0 && !data.trips.some((t: TrackedTripRow) => t.id === selectedTripId)) {
          setSelectedTripId(data.trips[0].id);
        }
      }
    } finally {
      setRefreshing(false);
    }
  }

  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) ?? null,
    [trips, selectedTripId]
  );

  const selectedTripPoints = useMemo(
    () => (selectedTrip ? getTripPathPoints(selectedTrip) : []),
    [selectedTrip]
  );

  const mapMarkers = useMemo<MapMarkerItem[]>(() => {
    const items: MapMarkerItem[] = [];

    if (showCampusPins) {
      for (const loc of locations) {
        items.push({
          id: `loc-${loc.id}`,
          lat: loc.latitude,
          lng: loc.longitude,
          title: loc.name,
          subtitle: `${loc.category.replaceAll("_", " ")} · ${loc.radius_meters} m geofence`,
          tone: "campus",
          radiusMeters: loc.radius_meters,
        });
      }
    }

    if (selectedTrip) {
      if (
        selectedTrip.start_lat !== null &&
        selectedTrip.start_lng !== null &&
        isValidLatLng(selectedTrip.start_lat, selectedTrip.start_lng)
      ) {
        items.push({
          id: `start-${selectedTrip.id}`,
          lat: selectedTrip.start_lat,
          lng: selectedTrip.start_lng,
          title: `Start: ${selectedTrip.start_place_name}`,
          subtitle: `${selectedTrip.vehicle_registration} · ${selectedTrip.driver_name}`,
          tone: "start",
        });
      }

      if (
        selectedTrip.end_lat !== null &&
        selectedTrip.end_lng !== null &&
        isValidLatLng(selectedTrip.end_lat, selectedTrip.end_lng)
      ) {
        items.push({
          id: `end-${selectedTrip.id}`,
          lat: selectedTrip.end_lat,
          lng: selectedTrip.end_lng,
          title: `End: ${selectedTrip.end_place_name || "Destination"}`,
          subtitle: `${selectedTrip.vehicle_registration} · ${selectedTrip.official_distance_km || "0"} km`,
          tone: "end",
        });
      } else if (selectedTrip.breadcrumbs.length > 0) {
        const latest = selectedTrip.breadcrumbs[selectedTrip.breadcrumbs.length - 1];
        items.push({
          id: `live-${selectedTrip.id}`,
          lat: latest.lat,
          lng: latest.lng,
          title: `Latest position: ${selectedTrip.vehicle_registration}`,
          subtitle: `${selectedTrip.driver_name} · ${new Date(latest.recorded_at).toLocaleTimeString()}`,
          tone: "live",
        });
      }
    }

    return items;
  }, [locations, selectedTrip, showCampusPins]);

  const mapRoutes = useMemo<MapRouteLine[]>(() => {
    if (!selectedTrip || selectedTripPoints.length < 2) return [];
    return [
      {
        id: `route-${selectedTrip.id}`,
        points: selectedTripPoints,
        color: selectedTrip.status === "in_progress" ? "#D4B106" : "#0E743B",
      },
    ];
  }, [selectedTrip, selectedTripPoints]);

  const mapCenter = useMemo<LatLngPoint>(() => {
    if (selectedTripPoints.length > 0) {
      return selectedTripPoints[selectedTripPoints.length - 1];
    }
    if (locations.length > 0) {
      return { lat: locations[0].latitude, lng: locations[0].longitude };
    }
    return UHAS_DEFAULT_CENTER;
  }, [locations, selectedTripPoints]);

  const inProgressCount = trips.filter((t) => t.status === "in_progress").length;

  const visibleTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trips;
    return trips.filter((t) =>
      [
        t.vehicle_registration,
        t.driver_name,
        t.department_name,
        t.purpose,
        t.start_place_name,
        t.end_place_name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [trips, search]);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`nav-pill ${statusFilter === "all" ? "nav-pill-active" : ""}`}
            onClick={() => {
              setStatusFilter("all");
              handleRefresh("all");
            }}
          >
            All trips ({trips.length})
          </button>
          <button
            type="button"
            className={`nav-pill ${statusFilter === "in_progress" ? "nav-pill-active" : ""}`}
            onClick={() => {
              setStatusFilter("in_progress");
              handleRefresh("in_progress");
            }}
          >
            In progress ({inProgressCount})
          </button>
          <button
            type="button"
            className={`nav-pill ${statusFilter === "completed" ? "nav-pill-active" : ""}`}
            onClick={() => {
              setStatusFilter("completed");
              handleRefresh("completed");
            }}
          >
            Completed
          </button>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <label className="row" style={{ gap: 6, fontSize: "0.85rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showCampusPins}
              onChange={(e) => setShowCampusPins(e.target.checked)}
            />
            Show campus points ({locations.length})
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={refreshing}
            onClick={() => handleRefresh(statusFilter)}
          >
            {refreshing ? "Refreshing..." : "Refresh map"}
          </button>
          <Link className="btn btn-secondary" href="/admin/locations">
            Manage campus points
          </Link>
        </div>
      </div>

      <GoogleMapCanvas
        title={
          selectedTrip
            ? `Google Maps Tracking · ${selectedTrip.vehicle_registration} (${selectedTrip.start_place_name} → ${selectedTrip.end_place_name || "In progress"})`
            : "UHAS Fleet & Trip Map Tracking (Google Maps)"
        }
        center={mapCenter}
        zoom={14}
        height={420}
        markers={mapMarkers}
        routes={mapRoutes}
      />

      {selectedTrip && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div>
              <span className={selectedTrip.status === "in_progress" ? "badge badge-warn" : "badge"}>
                {selectedTrip.status === "in_progress" ? "Live trip in progress" : "Completed trip"}
              </span>
              <h2 style={{ margin: "8px 0 4px" }}>
                {selectedTrip.vehicle_registration} - {selectedTrip.driver_name}
              </h2>
              <p className="muted" style={{ margin: 0 }}>
                {selectedTrip.department_name} &middot; {selectedTrip.purpose.replaceAll("_", " ")} &middot;{" "}
                <strong>{selectedTrip.start_place_name}</strong> &rarr;{" "}
                <strong>{selectedTrip.end_place_name || "En route"}</strong>
              </p>
            </div>
            <div className="row" style={{ gap: 10 }}>
              <div style={{ textAlign: "right" }}>
                <div className="muted" style={{ fontSize: "0.78rem" }}>
                  Odometer distance
                </div>
                <strong>{selectedTrip.official_distance_km ? `${selectedTrip.official_distance_km} km` : "-"}</strong>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="muted" style={{ fontSize: "0.78rem" }}>
                  GPS points recorded
                </div>
                <strong>{selectedTrip.breadcrumbs.length}</strong>
              </div>
              {getTripGoogleMapsHref(selectedTrip) && (
                <a
                  className="btn"
                  href={getTripGoogleMapsHref(selectedTrip)!}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open route in Google Maps
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="filter-bar">
          <h2 style={{ margin: 0 }}>Tracked Trips &amp; GPS Checkpoints ({visibleTrips.length})</h2>
          <input
            type="search"
            className="search-input"
            placeholder="Search plate, driver, unit, or route..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {visibleTrips.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            {trips.length === 0
              ? "No trips recorded yet. When drivers start or end duties from the Driver Console, their checkpoints and GPS breadcrumbs will appear here on Google Maps."
              : "No tracked trips match your search."}
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vehicle &amp; Driver</th>
                  <th>Route</th>
                  <th>Distance</th>
                  <th>GPS Breadcrumbs</th>
                  <th>Status</th>
                  <th>Map</th>
                </tr>
              </thead>
              <tbody>
                {visibleTrips.map((t) => {
                  const mapsHref = getTripGoogleMapsHref(t);
                  const isSelected = t.id === selectedTripId;
                  return (
                    <tr key={t.id} style={isSelected ? { background: "var(--bg-surface-subtle)" } : undefined}>
                      <td>
                        <strong>{t.vehicle_registration}</strong>
                        <div className="muted" style={{ fontSize: "0.82rem" }}>
                          {t.driver_name} · {t.department_name}
                        </div>
                      </td>
                      <td>
                        <strong>{t.start_place_name}</strong> &rarr; {t.end_place_name || "In progress"}
                        <div className="muted" style={{ fontSize: "0.8rem" }}>
                          {new Date(t.client_started_at).toLocaleString()}
                        </div>
                      </td>
                      <td>
                        {t.official_distance_km ? `${t.official_distance_km} km` : "-"}
                        {t.gps_checkpoint_distance_km && (
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            GPS: {t.gps_checkpoint_distance_km} km
                          </div>
                        )}
                      </td>
                      <td>{t.breadcrumbs.length}</td>
                      <td>
                        <span className={t.status === "completed" ? "badge" : "badge badge-warn"}>
                          {t.status.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <DropdownMenu
                          ariaLabel={`Map actions for ${t.vehicle_registration}`}
                          options={[
                            {
                              label: isSelected ? "Focused on map" : "Focus on map",
                              Icon: <MapPin size={15} />,
                              disabled: isSelected,
                              onClick: () => setSelectedTripId(t.id),
                            },
                            ...(mapsHref
                              ? ([
                                  {
                                    label: "Open in Google Maps",
                                    Icon: <ExternalLink size={15} />,
                                    onClick: () => {
                                      window.open(mapsHref, "_blank", "noopener,noreferrer");
                                    },
                                  },
                                ] satisfies DropdownMenuOption[])
                              : []),
                          ]}
                        >
                          Actions
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
