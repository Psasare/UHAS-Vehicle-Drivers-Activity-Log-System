"use client";

import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, ExternalLink, Pencil, Power, Trash2 } from "lucide-react";
import { DropdownMenu, type DropdownMenuOption } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { GoogleMapCanvas, type MapMarkerItem } from "@/components/google-map-canvas";
import {
  buildGoogleMapsPinUrl,
  isValidLatLng,
  parseGoogleMapsInput,
  UHAS_DEFAULT_CENTER,
  type LatLngPoint,
} from "@/lib/google-maps";

export interface LocationItem {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  is_active: boolean;
}

const CATEGORY_LABELS: Record<string, string> = {
  campus: "Campus",
  academic_block: "Academic Block / School",
  admin: "Administration",
  hospital: "Hospital / Clinical Site",
  workshop: "Workshop / Garage",
  fuel_station: "Fuel Station",
  other: "Other Duty Point",
};

export function LocationsManager({
  initialLocations,
  canManage,
}: {
  initialLocations: LocationItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [locations, setLocations] = useState(initialLocations);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialLocations[0]?.id ?? null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [name, setName] = useState("");
  const [category, setCategory] = useState("campus");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("200");
  const [mapsPaste, setMapsPaste] = useState("");

  async function refreshLocations() {
    const res = await fetch("/api/v1/locations");
    if (res.ok) {
      const data = await res.json();
      setLocations(data.locations);
    }
    router.refresh();
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setCategory("campus");
    setLatitude("");
    setLongitude("");
    setRadiusMeters("200");
    setMapsPaste("");
    setError(null);
  }

  function startEdit(loc: LocationItem) {
    setEditingId(loc.id);
    setSelectedId(loc.id);
    setName(loc.name);
    setCategory(loc.category);
    setLatitude(String(loc.latitude));
    setLongitude(String(loc.longitude));
    setRadiusMeters(String(loc.radius_meters));
    setMapsPaste("");
    setError(null);
    setNotice(`Editing "${loc.name}". Adjust the pin on Google Maps or update the fields below.`);
  }

  function applyCoordinates(pt: LatLngPoint, sourceLabel: string) {
    setLatitude(String(pt.lat));
    setLongitude(String(pt.lng));
    setError(null);
    setNotice(`${sourceLabel}: ${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`);
  }

  function handleParseMapsInput(rawValue: string) {
    setMapsPaste(rawValue);
    const parsed = parseGoogleMapsInput(rawValue);
    if (parsed) {
      applyCoordinates(parsed, "Coordinates extracted from Google Maps input");
    }
  }

  function handleCaptureCurrentGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Geolocation is not supported in this browser.");
      return;
    }
    setGpsBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        applyCoordinates(
          {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          },
          `Captured current GPS (±${Math.round(pos.coords.accuracy)} m)`
        );
      },
      (geoErr) => {
        setGpsBusy(false);
        setError(`Could not read GPS location: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    const radNum = Number(radiusMeters);
    if (!isValidLatLng(latNum, lngNum)) {
      setError("Select a point on Google Maps, capture GPS, or enter valid latitude and longitude.");
      return;
    }

    setSaving(true);
    try {
      const endpoint = editingId ? `/api/v1/locations/${editingId}` : "/api/v1/locations";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          category,
          latitude: latNum,
          longitude: lngNum,
          radius_meters: radNum,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save campus location.");
        return;
      }
      const savedId = data.location?.id ?? editingId;
      resetForm();
      if (savedId) setSelectedId(savedId);
      setNotice(editingId ? "Campus point updated." : "Campus point saved and ready for driver GPS matching.");
      await refreshLocations();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(loc: LocationItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/v1/locations/${loc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !loc.is_active }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Could not update location.");
      return;
    }
    await refreshLocations();
  }

  async function handleArchive(loc: LocationItem) {
    setError(null);
    setNotice(null);
    setRemovingId(loc.id);
    try {
      const res = await fetch(`/api/v1/locations/${loc.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Could not remove location.");
        return;
      }
      if (editingId === loc.id) resetForm();
      if (selectedId === loc.id) setSelectedId(null);
      setConfirmRemoveId(null);
      setNotice(`Removed "${loc.name}" from active campus points.`);
      await refreshLocations();
    } finally {
      setRemovingId(null);
    }
  }

  const pickerPoint = useMemo<LatLngPoint | null>(() => {
    if (!latitude.trim() || !longitude.trim()) return null;
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    return isValidLatLng(latNum, lngNum) ? { lat: latNum, lng: lngNum } : null;
  }, [latitude, longitude]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedId) ?? null,
    [locations, selectedId]
  );

  const mapCenter = useMemo<LatLngPoint>(() => {
    if (pickerPoint) return pickerPoint;
    if (selectedLocation) return { lat: selectedLocation.latitude, lng: selectedLocation.longitude };
    return UHAS_DEFAULT_CENTER;
  }, [pickerPoint, selectedLocation]);

  const mapMarkers = useMemo<MapMarkerItem[]>(
    () =>
      locations.map((loc) => ({
        id: loc.id,
        lat: loc.latitude,
        lng: loc.longitude,
        title: loc.name,
        subtitle: `${CATEGORY_LABELS[loc.category] ?? loc.category} · ${loc.radius_meters} m radius${loc.is_active ? "" : " (inactive)"}`,
        tone: loc.id === selectedId ? "selected" : "campus",
        radiusMeters: loc.is_active ? loc.radius_meters : undefined,
      })),
    [locations, selectedId]
  );

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <GoogleMapCanvas
        title="UHAS Campus & Duty Points (Google Maps)"
        center={mapCenter}
        zoom={15}
        height={380}
        markers={mapMarkers}
        pickerPoint={pickerPoint}
        pickerRadiusMeters={Number(radiusMeters) > 0 ? Number(radiusMeters) : 200}
        onPickPoint={canManage ? (pt) => applyCoordinates(pt, "Picked on Google Maps") : undefined}
        onSelectMarker={(id) => setSelectedId(id)}
      />

      {canManage && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: "0 0 4px" }}>
                {editingId ? "Edit UHAS campus point" : "Add UHAS campus or duty point"}
              </h2>
              <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
                Define every UHAS campus gate, school, hostel, hospital, workshop, or fuel station. Click the map,
                paste a Google Maps link, or capture your current GPS.
              </p>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCaptureCurrentGps}
                disabled={gpsBusy}
              >
                {gpsBusy ? "Locating..." : "Use current GPS"}
              </button>
              {editingId && (
                <button type="button" className="btn btn-secondary" onClick={resetForm}>
                  Cancel edit
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="field" style={{ marginBottom: 14 }}>
              <label htmlFor="l-gmaps-paste">Paste Google Maps link or coordinates (optional quick fill)</label>
              <input
                id="l-gmaps-paste"
                placeholder="https://www.google.com/maps/@6.6009,0.4832,17z  or  6.6009, 0.4832"
                value={mapsPaste}
                onChange={(e) => handleParseMapsInput(e.target.value)}
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="l-name">Location Name</label>
                <input
                  id="l-name"
                  required
                  placeholder="e.g. Sokode Main Gate, School of Pharmacy, Trafalgar Campus"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="l-cat">Category</label>
                <SelectMenu
                  id="l-cat"
                  value={category}
                  onChange={setCategory}
                  options={Object.entries(CATEGORY_LABELS).map(([val, label]) => ({
                    value: val,
                    label,
                  }))}
                />
              </div>
              <div className="field">
                <label htmlFor="l-lat">Latitude</label>
                <input
                  id="l-lat"
                  type="number"
                  step="any"
                  required
                  placeholder="6.600900"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="l-lng">Longitude</label>
                <input
                  id="l-lng"
                  type="number"
                  step="any"
                  required
                  placeholder="0.483200"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="l-rad">Geofence Radius (meters)</label>
                <input
                  id="l-rad"
                  type="number"
                  required
                  min={10}
                  max={5000}
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(e.target.value)}
                />
              </div>
            </div>

            {error && <p className="error">{error}</p>}
            {notice && (
              <p className="muted" style={{ color: "var(--uhas-emerald-600)", fontWeight: 600, marginBottom: 12 }}>
                {notice}
              </p>
            )}

            <button className="btn" type="submit" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Update campus point" : "Save campus point"}
            </button>
          </form>
        </div>
      )}

      <div className="card">
        {(() => {
          const q = search.trim().toLowerCase();
          const filteredLocations = q
            ? locations.filter((loc) =>
                [loc.name, loc.category, CATEGORY_LABELS[loc.category]]
                  .filter(Boolean)
                  .some((v) => String(v).toLowerCase().includes(q))
              )
            : locations;

          return (
            <>
              <div className="filter-bar">
                <h2 style={{ margin: 0 }}>Configured UHAS Campus &amp; Duty Points ({filteredLocations.length})</h2>
                <input
                  type="search"
                  className="search-input"
                  placeholder="Search campus point or category..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              {filteredLocations.length === 0 ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  {locations.length === 0
                    ? "No campus points have been added yet. Use the Google Maps form above to define UHAS campuses, gates, schools, clinics, workshops, and duty stops."
                    : "No campus points match your search."}
                </p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Category</th>
                        <th>Coordinates</th>
                        <th>Radius</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLocations.map((loc) => (
                        <Fragment key={loc.id}>
                          <tr
                            style={loc.id === selectedId ? { background: "var(--bg-surface-subtle)" } : undefined}
                          >
                            <td>
                              <strong>{loc.name}</strong>
                            </td>
                            <td>{CATEGORY_LABELS[loc.category] ?? loc.category}</td>
                            <td className="num">
                              {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                            </td>
                            <td className="num">{loc.radius_meters} m</td>
                            <td>
                              <span className={loc.is_active ? "badge" : "badge badge-muted"}>
                                {loc.is_active ? "active" : "inactive"}
                              </span>
                            </td>
                            <td>
                              <DropdownMenu
                                ariaLabel={`Actions for ${loc.name}`}
                                options={[
                                  {
                                    label: "Focus on map",
                                    Icon: <Crosshair size={15} />,
                                    onClick: () => setSelectedId(loc.id),
                                  },
                                  {
                                    label: "Open in Google Maps",
                                    Icon: <ExternalLink size={15} />,
                                    onClick: () => {
                                      window.open(
                                        buildGoogleMapsPinUrl(loc.latitude, loc.longitude),
                                        "_blank",
                                        "noopener,noreferrer"
                                      );
                                    },
                                  },
                                  ...(canManage
                                    ? ([
                                        {
                                          label: "Edit point",
                                          Icon: <Pencil size={15} />,
                                          onClick: () => {
                                            setConfirmRemoveId(null);
                                            startEdit(loc);
                                          },
                                        },
                                        {
                                          label: loc.is_active ? "Disable point" : "Enable point",
                                          Icon: <Power size={15} />,
                                          onClick: () => {
                                            void handleToggle(loc);
                                          },
                                        },
                                        {
                                          label: "Remove point",
                                          Icon: <Trash2 size={15} />,
                                          tone: "danger",
                                          onClick: () => {
                                            setError(null);
                                            setConfirmRemoveId(loc.id);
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
                          {canManage && confirmRemoveId === loc.id && (
                            <tr>
                              <td colSpan={6} style={{ background: "#fef2f2", padding: "14px 18px" }}>
                                <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                                  <div style={{ fontSize: "0.86rem", color: "#991b1b" }}>
                                    <strong>Remove &ldquo;{loc.name}&rdquo;?</strong> Drivers will no longer see this
                                    point for GPS matching, while historical trips keep their recorded place names.
                                  </div>
                                  <div className="row" style={{ gap: 8 }}>
                                    <button
                                      type="button"
                                      className="btn btn-danger"
                                      disabled={removingId === loc.id}
                                      onClick={() => void handleArchive(loc)}
                                    >
                                      {removingId === loc.id ? "Removing..." : "Confirm remove"}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      disabled={removingId === loc.id}
                                      onClick={() => setConfirmRemoveId(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
}
