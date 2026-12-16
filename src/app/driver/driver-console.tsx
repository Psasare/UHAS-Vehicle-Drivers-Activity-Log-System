"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Camera, Eye, Fuel, Receipt } from "lucide-react";
import { matchUhasLocation, type BreadcrumbPoint, type GeoLocationRecord } from "@/lib/geo";
import { GoogleMapCanvas, type MapMarkerItem, type MapRouteLine } from "@/components/google-map-canvas";
import { SelectMenu } from "@/components/ui/select-menu";
import { ReceiptModal } from "@/components/receipt-modal";
import { compressImageFile } from "@/lib/offline/image-compress";
import {
  buildGoogleMapsPinUrl,
  buildGoogleMapsRouteUrl,
  isValidLatLng,
  UHAS_DEFAULT_CENTER,
  type LatLngPoint,
} from "@/lib/google-maps";
import {
  clearOfflineData,
  getCachedValue,
  listOutboxMutations,
  saveCachedValue,
} from "@/lib/offline/db";
import { enqueueOfflineMutation, flushOfflineOutbox } from "@/lib/offline/sync-client";

interface VehicleOption {
  id: string;
  registration_number: string;
  make: string;
  model: string;
  current_odometer_km: string;
  odometer_status: string;
}

interface ActiveShift {
  id: string;
  local_idempotency_key?: string;
  vehicle_id: string;
  vehicle_registration: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_current_odometer_km: string;
  vehicle_odometer_status: string;
  work_date: string;
  opening_odometer_km: string;
  status: string;
  has_checklist_problem: boolean;
  is_from_prior_day: boolean;
  client_checked_in_at: string;
}

interface TripRow {
  id: string;
  local_idempotency_key?: string;
  purpose: string;
  start_place_name: string;
  end_place_name: string | null;
  start_lat?: number | null;
  start_lng?: number | null;
  end_lat?: number | null;
  end_lng?: number | null;
  start_odometer_km: string;
  end_odometer_km: string | null;
  gps_checkpoint_distance_km: string | null;
  official_distance_km: string | null;
  status: string;
  client_started_at: string;
  client_ended_at: string | null;
}

interface ShiftLogItem {
  id: string;
  shift_id: string | null;
  log_type: string;
  severity: string;
  title: string;
  notes: string;
  location_name: string | null;
  photo_key: string | null;
  client_occurred_at: string;
}

interface BootstrapData {
  today: string;
  assigned_vehicle: VehicleOption | null;
  available_vehicles: VehicleOption[];
  active_shift: ActiveShift | null;
  active_trip: TripRow | null;
  active_trip_breadcrumbs?: Array<{ lat: number; lng: number; recorded_at: string }>;
  shift_trips: TripRow[];
  shift_logs?: ShiftLogItem[];
  uhas_locations: GeoLocationRecord[];
  trip_purposes: { value: string; label: string }[];
}

const SHIFT_LOG_OPTIONS = [
  { value: "standby_waiting", label: "Standby / Waiting Duty" },
  { value: "handover", label: "Vehicle / Key Handover" },
  { value: "cleaning_prep", label: "Vehicle Cleaning & Prep" },
  { value: "official_duty", label: "Other Official Duty" },
  { value: "breakdown", label: "Breakdown / Mechanical Failure (Alerts Officer)" },
  { value: "road_incident", label: "Road Incident / Accident (Alerts Officer)" },
  { value: "other_activity", label: "General Shift Activity Note" },
];

const FUEL_LEVEL_OPTIONS = [
  { value: "", label: "Select fuel level" },
  { value: "Full", label: "Full tank" },
  { value: "3/4", label: "3/4 tank" },
  { value: "Half", label: "Half tank" },
  { value: "1/4", label: "1/4 tank" },
  { value: "Low / Reserve", label: "Low / Reserve" },
];

const CHECKLIST_LABELS: { key: string; label: string }[] = [
  { key: "tyres", label: "Tyres" },
  { key: "lights", label: "Lights & Indicators" },
  { key: "oil", label: "Engine Oil & Fluids" },
  { key: "brakes", label: "Brakes" },
  { key: "warning_lights", label: "Dashboard Warning Lights" },
  { key: "body_damage", label: "Body & Windscreen" },
];

interface GpsFix {
  lat: number;
  lng: number;
  accuracy: number;
  matchedPlace: string | null;
}

const BOOTSTRAP_CACHE_KEY = "driver_bootstrap";

export function DriverConsole() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Check-in form state
  const [vehicleId, setVehicleId] = useState("");
  const [openingOdo, setOpeningOdo] = useState("");
  const [checklist, setChecklist] = useState<Record<string, "ok" | "problem">>({
    tyres: "ok",
    lights: "ok",
    oil: "ok",
    brakes: "ok",
    warning_lights: "ok",
    body_damage: "ok",
  });
  const [conditionNotes, setConditionNotes] = useState("");

  // Start / End trip state
  const [purpose, setPurpose] = useState("staff_transport");
  const [startOdo, setStartOdo] = useState("");
  const [startPlace, setStartPlace] = useState("");
  const [passengers, setPassengers] = useState("");
  const [tripNotes, setTripNotes] = useState("");
  const [endOdo, setEndOdo] = useState("");
  const [endPlace, setEndPlace] = useState("");
  const [endNotes, setEndNotes] = useState("");
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [breadcrumbsSent, setBreadcrumbsSent] = useState(0);

  // Check-out state
  const [closingOdo, setClosingOdo] = useState("");
  const [closingFuelLevel, setClosingFuelLevel] = useState("");
  const [closingParkedAt, setClosingParkedAt] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [priorCloseOdo, setPriorCloseOdo] = useState("");

  // Duty / Standby / Incident Log state
  const [logType, setLogType] = useState("standby_waiting");
  const [logTitle, setLogTitle] = useState("");
  const [logLocation, setLogLocation] = useState("");
  const [logNotes, setLogNotes] = useState("");
  const [logPhotoKey, setLogPhotoKey] = useState<string | null>(null);
  const [uploadingLogPhoto, setUploadingLogPhoto] = useState(false);
  const [savingLog, setSavingLog] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<{ url: string; title: string } | null>(null);

  const pendingPointsRef = useRef<BreadcrumbPoint[]>([]);

  const applyBootstrapToForm = useCallback((json: BootstrapData) => {
    setData(json);
    if (json.assigned_vehicle) {
      setVehicleId((prev) => prev || json.assigned_vehicle!.id);
      setOpeningOdo((prev) => prev || json.assigned_vehicle!.current_odometer_km);
    }
    if (json.active_shift) {
      setStartOdo(json.active_shift.vehicle_current_odometer_km);
      setClosingOdo(json.active_shift.vehicle_current_odometer_km);
    }
    if (json.active_trip) {
      setEndOdo(json.active_trip.start_odometer_km);
    }
  }, []);

  const refreshPendingCount = useCallback(async () => {
    try {
      const list = await listOutboxMutations();
      setPendingCount(list.length);
      return list.length;
    } catch {
      return 0;
    }
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    const queued = await refreshPendingCount();

    // If offline or un-synced offline mutations exist, hydrate from cached local state first
    if (typeof navigator !== "undefined" && (!navigator.onLine || queued > 0)) {
      const cached = await getCachedValue<BootstrapData>(BOOTSTRAP_CACHE_KEY).catch(() => null);
      if (cached) {
        applyBootstrapToForm(cached);
        setLoading(false);
        if (!navigator.onLine) return;
      }
    }

    try {
      const res = await fetch("/api/v1/driver/bootstrap");
      if (res.status === 401 || res.status === 403) {
        await clearOfflineData();
        setPendingCount(0);
        setError("Session expired or account locked. Local offline data cleared.");
        return;
      }
      const json = (await res.json()) as BootstrapData & { error?: string };
      if (!res.ok) {
        setError(json.error || "Could not load driver state.");
        return;
      }
      await saveCachedValue(BOOTSTRAP_CACHE_KEY, json).catch(() => undefined);
      applyBootstrapToForm(json);
    } catch {
      const cached = await getCachedValue<BootstrapData>(BOOTSTRAP_CACHE_KEY).catch(() => null);
      if (cached) {
        applyBootstrapToForm(cached);
        setNotice("Offline mode: using saved campus locations and vehicle state.");
      } else {
        setError("Offline and no cached driver profile found yet. Connect once to initialize.");
      }
    } finally {
      setLoading(false);
    }
  }, [applyBootstrapToForm, refreshPendingCount]);

  const handleSyncNow = useCallback(async () => {
    if (syncing) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("Still offline. Saved entries will sync automatically once internet returns.");
      return;
    }
    setSyncing(true);
    setError(null);
    try {
      const summary = await flushOfflineOutbox();
      setPendingCount(summary.remaining);
      if (summary.lockedOut) {
        setError(summary.errors[0] || "Account locked or session expired.");
        return;
      }
      if (summary.synced > 0 || summary.duplicates > 0) {
        setNotice(
          `Synced ${summary.synced} offline ${summary.synced === 1 ? "entry" : "entries"}${
            summary.duplicates > 0 ? ` (${summary.duplicates} already recorded)` : ""
          }.`
        );
        await loadBootstrap();
      }
      if (summary.failed > 0) {
        setError(summary.errors[0] || `${summary.failed} pending item(s) need attention.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sync right now.");
    } finally {
      setSyncing(false);
    }
  }, [loadBootstrap, syncing]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);

    const onOnline = () => {
      setIsOnline(true);
      handleSyncNow();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    (async () => {
      const queued = await refreshPendingCount();
      if (navigator.onLine && queued > 0) {
        await handleSyncNow();
      } else {
        await loadBootstrap();
      }
    })();

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [handleSyncNow, loadBootstrap, refreshPendingCount]);

  // Best-effort foreground GPS breadcrumbs during an active trip
  useEffect(() => {
    const activeTrip = data?.active_trip;
    if (!activeTrip || typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return;
    }

    const flushBreadcrumbs = async () => {
      if (pendingPointsRef.current.length === 0) return;
      const batch = pendingPointsRef.current.splice(0, 50);

      if (!navigator.onLine || activeTrip.local_idempotency_key) {
        const res = await enqueueOfflineMutation("TRIP_BREADCRUMBS", {
          trip_id: activeTrip.local_idempotency_key ? undefined : activeTrip.id,
          trip_idempotency_key: activeTrip.local_idempotency_key,
          points: batch,
        }).catch(() => null);
        if (res) {
          setPendingCount(res.pendingCount);
          setBreadcrumbsSent((prev) => prev + batch.length);
        }
        return;
      }

      try {
        const res = await fetch(`/api/v1/trips/${activeTrip.id}/breadcrumbs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ points: batch }),
        });
        if (res.ok) {
          const r = await res.json();
          setBreadcrumbsSent((prev) => prev + (r.inserted || 0));
        }
      } catch {
        // Queue for batch sync if network dropped mid-trip
        const queued = await enqueueOfflineMutation("TRIP_BREADCRUMBS", {
          trip_id: activeTrip.id,
          points: batch,
        }).catch(() => null);
        if (queued) setPendingCount(queued.pendingCount);
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > 50) return;
        pendingPointsRef.current.push({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_meters: pos.coords.accuracy,
          speed_mps: pos.coords.speed,
          recorded_at: new Date(pos.timestamp).toISOString(),
        });
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
    );

    const intervalId = window.setInterval(flushBreadcrumbs, 25_000);
    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(intervalId);
      flushBreadcrumbs();
    };
  }, [data?.active_trip]);

  function captureGpsCheckpoint(target: "start" | "end") {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setError("GPS is not supported in this browser. Enter the place name manually.");
      return;
    }
    setGpsBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const matched = data
          ? matchUhasLocation(pos.coords.latitude, pos.coords.longitude, data.uhas_locations)
          : null;
        const fix: GpsFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          matchedPlace: matched?.placeName ?? null,
        };
        setGpsFix(fix);
        if (matched?.placeName) {
          if (target === "start") setStartPlace(matched.placeName);
          else setEndPlace(matched.placeName);
        }
        setGpsBusy(false);
      },
      (geoErr) => {
        setError(`GPS unavailable (${geoErr.message}). You can still type the place name manually.`);
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 15_000 }
    );
  }

  async function persistOptimistic(next: BootstrapData) {
    setData(next);
    await saveCachedValue(BOOTSTRAP_CACHE_KEY, next).catch(() => undefined);
  }

  async function handleCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const key = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const payload = {
      idempotency_key: key,
      vehicle_id: vehicleId,
      opening_odometer_km: Number(openingOdo),
      checklist_json: checklist,
      condition_notes: conditionNotes || null,
      client_occurred_at: nowIso,
    };

    const saveOfflineCheckIn = async () => {
      const { pendingCount: nextCount } = await enqueueOfflineMutation("SHIFT_CHECK_IN", payload, {
        idempotencyKey: key,
        clientOccurredAt: nowIso,
      });
      setPendingCount(nextCount);
      const v = data.available_vehicles.find((x) => x.id === vehicleId);
      const optimisticShift: ActiveShift = {
        id: `offline-shift-${key}`,
        local_idempotency_key: key,
        vehicle_id: vehicleId,
        vehicle_registration: v?.registration_number || "Vehicle",
        vehicle_make: v?.make || "",
        vehicle_model: v?.model || "",
        vehicle_current_odometer_km: String(openingOdo),
        vehicle_odometer_status: v?.odometer_status || "working",
        work_date: nowIso.slice(0, 10),
        opening_odometer_km: String(openingOdo),
        status: "open",
        has_checklist_problem: Object.values(checklist).includes("problem"),
        is_from_prior_day: false,
        client_checked_in_at: nowIso,
      };
      await persistOptimistic({ ...data, active_shift: optimisticShift, active_trip: null, shift_trips: [] });
      setStartOdo(String(openingOdo));
      setClosingOdo(String(openingOdo));
      setConditionNotes("");
      setNotice("Check-in saved offline. Will sync automatically when internet returns.");
    };

    try {
      if (!navigator.onLine || pendingCount > 0) {
        await saveOfflineCheckIn();
        return;
      }
      const res = await fetch("/api/v1/shifts/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Check-in failed.");
        return;
      }
      setConditionNotes("");
      setNotice(
        json.issue_report
          ? "Checked in! A maintenance issue report was sent to the Fleet Officer."
          : "Checked in for today."
      );
      await loadBootstrap();
    } catch {
      await saveOfflineCheckIn();
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckOut(
    shift: ActiveShift,
    odometerValue: string,
    markUnclosed = false,
    extraNotes?: string
  ) {
    if (!data) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const key = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const payload = {
      shift_id: shift.local_idempotency_key ? undefined : shift.id,
      shift_idempotency_key: shift.local_idempotency_key,
      closing_odometer_km: markUnclosed ? null : Number(odometerValue),
      mark_unclosed: markUnclosed,
      condition_notes: extraNotes || null,
      client_occurred_at: nowIso,
    };

    const saveOfflineCheckOut = async () => {
      const { pendingCount: nextCount } = await enqueueOfflineMutation("SHIFT_CHECK_OUT", payload, {
        idempotencyKey: key,
        clientOccurredAt: nowIso,
      });
      setPendingCount(nextCount);
      await persistOptimistic({ ...data, active_shift: null, active_trip: null, shift_trips: [] });
      setClosingFuelLevel("");
      setClosingParkedAt("");
      setClosingNotes("");
      setNotice("Check-out saved offline. Will sync automatically when internet returns.");
    };

    try {
      if (!navigator.onLine || pendingCount > 0 || shift.local_idempotency_key) {
        await saveOfflineCheckOut();
        return;
      }
      const res = await fetch(`/api/v1/shifts/${shift.id}/check-out`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Check-out failed.");
        return;
      }
      setClosingFuelLevel("");
      setClosingParkedAt("");
      setClosingNotes("");
      setNotice(
        markUnclosed
          ? "Previous shift flagged for the Fleet Officer. You can now check in for today."
          : "Checked out for the day."
      );
      await loadBootstrap();
    } catch {
      await saveOfflineCheckOut();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogPhoto(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file, { maxWidth: 1200, quality: 0.78 });
      const fd = new FormData();
      fd.append("file", new File([compressed.blob], "shift-incident.jpg", { type: compressed.mimeType }));
      fd.append("purpose", "incident_photo");
      const res = await fetch("/api/v1/media/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not upload photo.");
        return;
      }
      setLogPhotoKey(json.object_key);
      setNotice(`Photo attached (${Math.round(compressed.byteSize / 1024)} KB).`);
    } catch {
      setError("Could not compress or upload photo.");
    } finally {
      setUploadingLogPhoto(false);
    }
  }

  async function handleSaveShiftLog(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingLog(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/driver/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shift_id: data.active_shift && !data.active_shift.local_idempotency_key ? data.active_shift.id : null,
          vehicle_id: data.active_shift?.vehicle_id || vehicleId || data.assigned_vehicle?.id || null,
          log_type: logType,
          title: logTitle.trim(),
          notes: logNotes.trim(),
          location_name: logLocation.trim() || gpsFix?.matchedPlace || null,
          latitude: gpsFix?.lat ?? null,
          longitude: gpsFix?.lng ?? null,
          photo_key: logPhotoKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not save shift activity log.");
        return;
      }
      const isUrgent = logType === "breakdown" || logType === "road_incident";
      setLogTitle("");
      setLogLocation("");
      setLogNotes("");
      setLogPhotoKey(null);
      setNotice(
        isUrgent
          ? "Incident recorded and Fleet Officer has been alerted."
          : "Shift activity log recorded."
      );
      await loadBootstrap();
    } finally {
      setSavingLog(false);
    }
  }

  async function handleStartTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.active_shift) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const key = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const matched = gpsFix
      ? matchUhasLocation(gpsFix.lat, gpsFix.lng, data.uhas_locations)
      : null;
    const resolvedStartName =
      matched?.placeName ||
      startPlace.trim() ||
      (gpsFix ? `GPS (${gpsFix.lat.toFixed(4)}, ${gpsFix.lng.toFixed(4)})` : "Unspecified start location");

    const payload = {
      idempotency_key: key,
      shift_id: data.active_shift.local_idempotency_key ? undefined : data.active_shift.id,
      shift_idempotency_key: data.active_shift.local_idempotency_key,
      purpose,
      start_odometer_km: Number(startOdo),
      start_lat: gpsFix?.lat ?? null,
      start_lng: gpsFix?.lng ?? null,
      start_place_name: resolvedStartName,
      passengers_summary: passengers || null,
      notes: tripNotes || null,
      client_started_at: nowIso,
    };

    const saveOfflineStart = async () => {
      const { pendingCount: nextCount } = await enqueueOfflineMutation("TRIP_START", payload, {
        idempotencyKey: key,
        clientOccurredAt: nowIso,
      });
      setPendingCount(nextCount);
      const optimisticTrip: TripRow = {
        id: `offline-trip-${key}`,
        local_idempotency_key: key,
        purpose,
        start_place_name: resolvedStartName,
        end_place_name: null,
        start_lat: gpsFix?.lat ?? null,
        start_lng: gpsFix?.lng ?? null,
        end_lat: null,
        end_lng: null,
        start_odometer_km: String(startOdo),
        end_odometer_km: null,
        gps_checkpoint_distance_km: null,
        official_distance_km: null,
        status: "in_progress",
        client_started_at: nowIso,
        client_ended_at: null,
      };
      await persistOptimistic({
        ...data,
        active_trip: optimisticTrip,
        shift_trips: [optimisticTrip, ...data.shift_trips],
      });
      setEndOdo(String(startOdo));
      setGpsFix(null);
      setBreadcrumbsSent(0);
      setPassengers("");
      setTripNotes("");
      setNotice(`Trip started offline from ${resolvedStartName}.`);
    };

    try {
      if (!navigator.onLine || pendingCount > 0 || data.active_shift.local_idempotency_key) {
        await saveOfflineStart();
        return;
      }
      const res = await fetch("/api/v1/trips/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not start trip.");
        return;
      }
      setGpsFix(null);
      setBreadcrumbsSent(0);
      setPassengers("");
      setTripNotes("");
      setNotice(`Trip started from ${json.trip.start_place_name}.`);
      await loadBootstrap();
    } catch {
      await saveOfflineStart();
    } finally {
      setBusy(false);
    }
  }

  async function handleEndTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.active_trip || !data.active_shift) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const key = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const matched = gpsFix ? matchUhasLocation(gpsFix.lat, gpsFix.lng, data.uhas_locations) : null;
    const resolvedEndName =
      matched?.placeName ||
      endPlace.trim() ||
      (gpsFix ? `GPS (${gpsFix.lat.toFixed(4)}, ${gpsFix.lng.toFixed(4)})` : "Unspecified destination");

    const payload = {
      trip_id: data.active_trip.local_idempotency_key ? undefined : data.active_trip.id,
      trip_idempotency_key: data.active_trip.local_idempotency_key,
      end_odometer_km: Number(endOdo),
      end_lat: gpsFix?.lat ?? null,
      end_lng: gpsFix?.lng ?? null,
      end_place_name: resolvedEndName,
      notes: endNotes || null,
      client_ended_at: nowIso,
    };

    const saveOfflineEnd = async () => {
      const { pendingCount: nextCount } = await enqueueOfflineMutation("TRIP_END", payload, {
        idempotencyKey: key,
        clientOccurredAt: nowIso,
      });
      setPendingCount(nextCount);
      const distKm = Math.max(0, Number(endOdo) - Number(data.active_trip!.start_odometer_km)).toFixed(2);
      const updatedTrips = data.shift_trips.map((t) =>
        t.id === data.active_trip!.id
          ? {
              ...t,
              end_place_name: resolvedEndName,
              end_odometer_km: String(endOdo),
              official_distance_km: distKm,
              status: "completed",
              client_ended_at: nowIso,
            }
          : t
      );
      await persistOptimistic({
        ...data,
        active_shift: {
          ...data.active_shift!,
          vehicle_current_odometer_km: String(endOdo),
        },
        active_trip: null,
        shift_trips: updatedTrips,
      });
      setStartOdo(String(endOdo));
      setClosingOdo(String(endOdo));
      setGpsFix(null);
      setEndPlace("");
      setEndNotes("");
      setNotice(`Trip ended offline (${distKm} km). Saved to sync queue.`);
    };

    try {
      if (!navigator.onLine || pendingCount > 0 || data.active_trip.local_idempotency_key) {
        await saveOfflineEnd();
        return;
      }
      const res = await fetch(`/api/v1/trips/${data.active_trip.id}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not end trip.");
        return;
      }
      setGpsFix(null);
      setEndPlace("");
      setEndNotes("");
      setNotice(
        `Trip completed (${json.trip.official_distance_km} km)${
          json.anomaly_raised ? " (flagged for distance review)." : "."
        }`
      );
      await loadBootstrap();
    } catch {
      await saveOfflineEnd();
    } finally {
      setBusy(false);
    }
  }

  const driverMapData = useMemo(() => {
    const markers: MapMarkerItem[] = [];
    const routes: MapRouteLine[] = [];
    let center: LatLngPoint = UHAS_DEFAULT_CENTER;

    if (data?.uhas_locations) {
      for (const loc of data.uhas_locations) {
        markers.push({
          id: `loc-${loc.id}`,
          lat: Number(loc.latitude),
          lng: Number(loc.longitude),
          title: loc.name,
          subtitle: `${loc.category.replaceAll("_", " ")} · ${loc.radius_meters} m`,
          tone: "campus",
          radiusMeters: Number(loc.radius_meters),
        });
      }
      if (data.uhas_locations.length > 0) {
        center = {
          lat: Number(data.uhas_locations[0].latitude),
          lng: Number(data.uhas_locations[0].longitude),
        };
      }
    }

    const trip = data?.active_trip;
    if (trip) {
      const pathPts: LatLngPoint[] = [];
      const sLat = trip.start_lat != null ? Number(trip.start_lat) : null;
      const sLng = trip.start_lng != null ? Number(trip.start_lng) : null;
      if (sLat !== null && sLng !== null && isValidLatLng(sLat, sLng)) {
        pathPts.push({ lat: sLat, lng: sLng });
        markers.push({
          id: `trip-start-${trip.id}`,
          lat: sLat,
          lng: sLng,
          title: `Start: ${trip.start_place_name}`,
          tone: "start",
        });
        center = { lat: sLat, lng: sLng };
      }
      for (const bc of data?.active_trip_breadcrumbs ?? []) {
        if (isValidLatLng(bc.lat, bc.lng)) {
          pathPts.push({ lat: bc.lat, lng: bc.lng });
          center = { lat: bc.lat, lng: bc.lng };
        }
      }
      if (gpsFix && isValidLatLng(gpsFix.lat, gpsFix.lng)) {
        pathPts.push({ lat: gpsFix.lat, lng: gpsFix.lng });
      }
      if (pathPts.length >= 2) {
        routes.push({ id: `driver-active-${trip.id}`, points: pathPts, color: "#0E743B" });
      }
    }

    if (gpsFix && isValidLatLng(gpsFix.lat, gpsFix.lng)) {
      markers.push({
        id: "driver-live-gps",
        lat: gpsFix.lat,
        lng: gpsFix.lng,
        title: gpsFix.matchedPlace ? `Current GPS: ${gpsFix.matchedPlace}` : "Current GPS Position",
        subtitle: `±${gpsFix.accuracy} m`,
        tone: "live",
      });
      center = { lat: gpsFix.lat, lng: gpsFix.lng };
    }

    return { markers, routes, center };
  }, [data, gpsFix]);

  if (loading) {
    return <div className="card muted">Loading driver workspace...</div>;
  }

  if (!data) {
    return (
      <div className="card">
        <p className="error">{error || "Unable to load driver workspace."}</p>
        <button className="btn" type="button" onClick={loadBootstrap}>
          Retry
        </button>
      </div>
    );
  }

  const activeShift = data.active_shift;
  const activeTrip = data.active_trip;
  const shiftLogs = data.shift_logs ?? [];

  function composeCheckOutNotes(): string | undefined {
    const parts: string[] = [];
    if (closingFuelLevel) parts.push(`Fuel level: ${closingFuelLevel}`);
    if (closingParkedAt.trim()) parts.push(`Parked at: ${closingParkedAt.trim()}`);
    if (closingNotes.trim()) parts.push(closingNotes.trim());
    return parts.length > 0 ? parts.join(" | ") : undefined;
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card" style={{ padding: "14px 18px", marginBottom: 0 }}>
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <span className={isOnline ? "badge" : "badge badge-warn"}>
              {isOnline ? "Online" : "Offline mode"}
            </span>
            {pendingCount > 0 ? (
              <span className="muted" style={{ fontWeight: 600, fontSize: "0.84rem" }}>
                {pendingCount} pending sync
              </span>
            ) : (
              <span className="muted" style={{ fontSize: "0.84rem" }}>
                All entries synced
              </span>
            )}
            <span className="badge badge-muted">
              {activeTrip
                ? "On active trip"
                : activeShift
                  ? "Shift checked in"
                  : "Not checked in"}
            </span>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Link
              href="/driver/expenses"
              className="btn btn-secondary"
              style={{ padding: "7px 12px", fontSize: "0.82rem" }}
            >
              <Receipt size={14} />
              <span>Log expense</span>
            </Link>
            <Link
              href="/driver/fuel"
              className="btn btn-secondary"
              style={{ padding: "7px 12px", fontSize: "0.82rem" }}
            >
              <Fuel size={14} />
              <span>Log fuel</span>
            </Link>
            {pendingCount > 0 && (
              <button
                className="btn"
                style={{ padding: "7px 12px", fontSize: "0.82rem" }}
                type="button"
                disabled={syncing || !isOnline}
                onClick={handleSyncNow}
              >
                {syncing ? "Syncing..." : "Sync now"}
              </button>
            )}
          </div>
        </div>
      </div>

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

      {activeShift?.is_from_prior_day && (
        <div className="alert-banner">
          <strong>Unclosed shift from {activeShift.work_date}</strong> ({activeShift.vehicle_registration}).
          Close yesterday&apos;s shift before checking in for today:
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="prior-odo">Closing Odometer (km)</label>
            <input
              id="prior-odo"
              type="number"
              step="0.1"
              value={priorCloseOdo}
              onChange={(e) => setPriorCloseOdo(e.target.value)}
              placeholder={`>= ${activeShift.opening_odometer_km}`}
            />
          </div>
          <div className="row">
            <button
              className="btn"
              type="button"
              disabled={busy || !priorCloseOdo}
              onClick={() => handleCheckOut(activeShift, priorCloseOdo, false)}
            >
              Close Prior Shift
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy}
              onClick={() => handleCheckOut(activeShift, "", true)}
            >
              Unknown Odometer (Notify Fleet Officer)
            </button>
          </div>
        </div>
      )}

      {!activeShift && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>1. Start-of-Day Check-In</h2>
          {data.available_vehicles.length === 0 ? (
            <p className="muted">
              No vehicle is assigned to your account or department yet. Ask the Fleet Officer to register and assign a
              vehicle in Fleet Admin.
            </p>
          ) : (
            <form onSubmit={handleCheckIn}>
              <div className="field">
                <label htmlFor="ci-veh">Vehicle</label>
                <SelectMenu
                  id="ci-veh"
                  required
                  value={vehicleId}
                  onChange={(val) => {
                    setVehicleId(val);
                    const v = data.available_vehicles.find((x) => x.id === val);
                    if (v) setOpeningOdo(v.current_odometer_km);
                  }}
                  options={data.available_vehicles.map((v) => ({
                    value: v.id,
                    label: `${v.registration_number} - ${v.make} ${v.model} (${v.current_odometer_km} km)`,
                  }))}
                />
              </div>

              <div className="field">
                <label htmlFor="ci-odo">Opening Odometer (km)</label>
                <input
                  id="ci-odo"
                  type="number"
                  step="0.1"
                  required
                  value={openingOdo}
                  onChange={(e) => setOpeningOdo(e.target.value)}
                />
              </div>

              <h3 style={{ marginBottom: 4 }}>30-Second Pre-Trip Checklist</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                Marking any item as Problem automatically alerts the Fleet Officer.
              </p>

              <div style={{ marginBottom: 14 }}>
                {CHECKLIST_LABELS.map((item) => {
                  const val = checklist[item.key] || "ok";
                  return (
                    <div key={item.key} className="checklist-row">
                      <span>{item.label}</span>
                      <div className="checklist-toggle">
                        <button
                          type="button"
                          className={`toggle-btn ${val === "ok" ? "active-ok" : ""}`}
                          onClick={() => setChecklist((prev) => ({ ...prev, [item.key]: "ok" }))}
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          className={`toggle-btn ${val === "problem" ? "active-problem" : ""}`}
                          onClick={() => setChecklist((prev) => ({ ...prev, [item.key]: "problem" }))}
                        >
                          Problem
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="field">
                <label htmlFor="ci-notes">Condition Notes</label>
                <input
                  id="ci-notes"
                  value={conditionNotes}
                  onChange={(e) => setConditionNotes(e.target.value)}
                />
              </div>

              <button className="btn btn-lg" type="submit" disabled={busy}>
                {busy ? "Checking in..." : "Check In for Today"}
              </button>
            </form>
          )}
        </div>
      )}

      {activeShift && !activeShift.is_from_prior_day && (
        <>
          <div className="instrument-card">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <span className="badge badge-dark">Active shift · {activeShift.work_date}</span>
                <h2 style={{ margin: "10px 0 4px", fontSize: "1.45rem", letterSpacing: "-0.025em", color: "#ffffff" }}>
                  {activeShift.vehicle_registration}
                </h2>
                <p className="muted" style={{ margin: 0 }}>
                  {activeShift.vehicle_make} {activeShift.vehicle_model}
                </p>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="telemetry-label">Current odometer</div>
                <div className="num" style={{ fontSize: "1.6rem", fontWeight: 700, color: "#F3EC18" }}>
                  {activeShift.vehicle_current_odometer_km} km
                </div>
                <div className="muted" style={{ fontSize: "0.78rem" }}>
                  Opened at {activeShift.opening_odometer_km} km
                </div>
              </div>
            </div>
          </div>

          {activeTrip ? (
            <div className="card">
              <span className="badge badge-warn">Trip In Progress</span>
              <h2 style={{ margin: "8px 0 6px" }}>From: {activeTrip.start_place_name}</h2>
              <p className="muted" style={{ marginTop: 0 }}>
                Purpose: <strong>{activeTrip.purpose}</strong> &middot; Start Odometer:{" "}
                <strong>{activeTrip.start_odometer_km} km</strong> &middot; Foreground GPS points:{" "}
                <strong>{breadcrumbsSent}</strong>
                <br />
                Safe to lock your phone while driving. Odometer and start/end GPS checkpoints are primary.
              </p>

              <div className="gps-box">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div>
                    <strong>End GPS Checkpoint</strong>
                    <div className="muted">
                      {gpsFix
                        ? gpsFix.matchedPlace
                          ? `Matched: ${gpsFix.matchedPlace} (±${gpsFix.accuracy}m)`
                          : `GPS Locked: ${gpsFix.lat.toFixed(4)}, ${gpsFix.lng.toFixed(4)} (±${gpsFix.accuracy}m)`
                        : "Tap to capture destination coordinates"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={gpsBusy}
                    onClick={() => captureGpsCheckpoint("end")}
                  >
                    {gpsBusy ? "Locating..." : "Detect End GPS"}
                  </button>
                </div>
              </div>

              <form onSubmit={handleEndTrip}>
                {data.uhas_locations.length > 0 && (
                  <div className="field">
                    <label htmlFor="et-campus">Quick Pick UHAS Campus Point</label>
                    <SelectMenu
                      id="et-campus"
                      value={data.uhas_locations.some((l) => l.name === endPlace) ? endPlace : ""}
                      onChange={(val) => {
                        if (val) setEndPlace(val);
                      }}
                      options={[
                        { value: "", label: "Choose a campus point or type below" },
                        ...data.uhas_locations.map((l) => ({ value: l.name, label: l.name })),
                      ]}
                    />
                  </div>
                )}
                <div className="field">
                  <label htmlFor="et-place">Destination Place Name</label>
                  <input
                    id="et-place"
                    value={endPlace}
                    onChange={(e) => setEndPlace(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="et-odo">End Odometer (km)</label>
                  <input
                    id="et-odo"
                    type="number"
                    step="0.1"
                    required
                    value={endOdo}
                    onChange={(e) => setEndOdo(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="et-notes">
                    Notes {activeShift.vehicle_odometer_status === "faulty" ? "(required, odometer faulty)" : "(optional)"}
                  </label>
                  <input
                    id="et-notes"
                    required={activeShift.vehicle_odometer_status === "faulty"}
                    value={endNotes}
                    onChange={(e) => setEndNotes(e.target.value)}
                  />
                </div>
                <button className="btn btn-lg" type="submit" disabled={busy}>
                  {busy ? "Ending trip..." : "End Trip"}
                </button>
              </form>
            </div>
          ) : (
            <>
              <div className="card">
                <h2 style={{ marginTop: 0 }}>Start a Trip</h2>

                <div className="gps-box">
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <div>
                      <strong>Start GPS Checkpoint</strong>
                      <div className="muted">
                        {gpsFix
                          ? gpsFix.matchedPlace
                            ? `Matched: ${gpsFix.matchedPlace} (±${gpsFix.accuracy}m)`
                            : `GPS Locked: ${gpsFix.lat.toFixed(4)}, ${gpsFix.lng.toFixed(4)} (±${gpsFix.accuracy}m)`
                          : "Tap to auto-detect campus location"}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={gpsBusy}
                      onClick={() => captureGpsCheckpoint("start")}
                    >
                      {gpsBusy ? "Locating..." : "Detect GPS"}
                    </button>
                  </div>
                </div>

                <form onSubmit={handleStartTrip}>
                  <div className="field">
                    <label htmlFor="st-purpose">Trip Purpose</label>
                    <SelectMenu
                      id="st-purpose"
                      value={purpose}
                      onChange={setPurpose}
                      options={data.trip_purposes.map((p) => ({
                        value: p.value,
                        label: p.label,
                      }))}
                    />
                  </div>
                  {data.uhas_locations.length > 0 && (
                    <div className="field">
                      <label htmlFor="st-campus">Quick Pick UHAS Campus Point</label>
                      <SelectMenu
                        id="st-campus"
                        value={data.uhas_locations.some((l) => l.name === startPlace) ? startPlace : ""}
                        onChange={(val) => {
                          if (val) setStartPlace(val);
                        }}
                        options={[
                          { value: "", label: "Choose a campus point or type below" },
                          ...data.uhas_locations.map((l) => ({ value: l.name, label: l.name })),
                        ]}
                      />
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="st-place">Start Place Name</label>
                    <input
                      id="st-place"
                      value={startPlace}
                      onChange={(e) => setStartPlace(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="st-odo">Start Odometer (km)</label>
                    <input
                      id="st-odo"
                      type="number"
                      step="0.1"
                      required
                      value={startOdo}
                      onChange={(e) => setStartOdo(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="st-pass">Passengers / Items Carried</label>
                    <input
                      id="st-pass"
                      value={passengers}
                      onChange={(e) => setPassengers(e.target.value)}
                    />
                  </div>
                  <button className="btn btn-lg" type="submit" disabled={busy}>
                    {busy ? "Starting trip..." : "Start Trip"}
                  </button>
                </form>
              </div>

              <div className="card">
                <h2 style={{ marginTop: 0 }}>End-of-Day Check-Out &amp; Handover</h2>
                <div className="form-grid-3" style={{ marginBottom: 14 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="co-odo">Closing Odometer (km)</label>
                    <input
                      id="co-odo"
                      type="number"
                      step="0.1"
                      required
                      value={closingOdo}
                      onChange={(e) => setClosingOdo(e.target.value)}
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="co-fuel">Fuel Level</label>
                    <SelectMenu
                      id="co-fuel"
                      value={closingFuelLevel}
                      onChange={setClosingFuelLevel}
                      options={FUEL_LEVEL_OPTIONS}
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="co-park">Parked At</label>
                    <input
                      id="co-park"
                      value={closingParkedAt}
                      onChange={(e) => setClosingParkedAt(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="co-notes">Handover / End-of-Day Notes</label>
                  <input
                    id="co-notes"
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                  />
                </div>
                <button
                  className="btn btn-secondary btn-lg"
                  type="button"
                  disabled={busy || !closingOdo}
                  onClick={() => handleCheckOut(activeShift, closingOdo, false, composeCheckOutNotes())}
                >
                  {busy ? "Checking out..." : "Check Out for Today"}
                </button>
              </div>
            </>
          )}

          <div style={{ marginBottom: 16 }}>
            <GoogleMapCanvas
              title={
                activeTrip
                  ? `Live Trip Map · From ${activeTrip.start_place_name}`
                  : gpsFix?.matchedPlace
                    ? `Current Location · ${gpsFix.matchedPlace}`
                    : "UHAS Campus & Route Map (Google Maps)"
              }
              center={driverMapData.center}
              zoom={15}
              height={260}
              markers={driverMapData.markers}
              routes={driverMapData.routes}
            />
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Today&apos;s Trips ({data.shift_trips.length})</h2>
            {data.shift_trips.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                No trips logged yet today.
              </p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Route</th>
                      <th>Purpose</th>
                      <th>Distance</th>
                      <th>Status</th>
                      <th>Map</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.shift_trips.map((t) => {
                      const sLat = t.start_lat != null ? Number(t.start_lat) : null;
                      const sLng = t.start_lng != null ? Number(t.start_lng) : null;
                      const eLat = t.end_lat != null ? Number(t.end_lat) : null;
                      const eLng = t.end_lng != null ? Number(t.end_lng) : null;
                      const hasStart = sLat !== null && sLng !== null && isValidLatLng(sLat, sLng);
                      const hasEnd = eLat !== null && eLng !== null && isValidLatLng(eLat, eLng);
                      const mapHref = hasStart && hasEnd
                        ? buildGoogleMapsRouteUrl({ lat: sLat, lng: sLng }, { lat: eLat, lng: eLng })
                        : hasStart
                          ? buildGoogleMapsPinUrl(sLat, sLng)
                          : hasEnd
                            ? buildGoogleMapsPinUrl(eLat, eLng)
                            : null;
                      return (
                        <tr key={t.id}>
                          <td>
                            <strong>{t.start_place_name}</strong> &rarr; {t.end_place_name || "In progress"}
                          </td>
                          <td>{t.purpose}</td>
                          <td>{t.official_distance_km ? `${t.official_distance_km} km` : "-"}</td>
                          <td>
                            <span className={t.status === "completed" ? "badge" : "badge badge-warn"}>{t.status}</span>
                          </td>
                          <td>
                            {mapHref ? (
                              <a
                                className="btn btn-secondary"
                                style={{ padding: "4px 8px", fontSize: "0.78rem" }}
                                href={mapHref}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Maps
                              </a>
                            ) : (
                              <span className="muted">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <div className="card" style={{ marginBottom: 0 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Duty Notes, Standby &amp; Incident Log</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
              Record standby/waiting duty, vehicle handover, cleaning, breakdowns, or road incidents during your shift.
              Breakdowns and road incidents alert the Fleet Officer immediately.
            </p>
          </div>
          {(logType === "breakdown" || logType === "road_incident") && (
            <span className="badge badge-danger">
              <AlertTriangle size={13} style={{ marginRight: 4 }} />
              Alerts Fleet Officer
            </span>
          )}
        </div>

        <form onSubmit={handleSaveShiftLog}>
          <div className="form-grid-3" style={{ marginBottom: 12 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="sl-type">Activity / Incident Type</label>
              <SelectMenu
                id="sl-type"
                value={logType}
                onChange={setLogType}
                options={SHIFT_LOG_OPTIONS}
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="sl-title">Short Title</label>
              <input
                id="sl-title"
                required
                value={logTitle}
                onChange={(e) => setLogTitle(e.target.value)}
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="sl-loc">Location</label>
              <input
                id="sl-loc"
                value={logLocation}
                onChange={(e) => setLogLocation(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="sl-notes">Details</label>
            <input
              id="sl-notes"
              required
              value={logNotes}
              onChange={(e) => setLogNotes(e.target.value)}
            />
          </div>

          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <label
                className="btn btn-secondary"
                style={{ padding: "8px 12px", fontSize: "0.82rem", cursor: "pointer" }}
              >
                <Camera size={14} />
                <span>{uploadingLogPhoto ? "Uploading photo..." : logPhotoKey ? "Replace photo" : "Attach photo"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleLogPhotoChange}
                  disabled={uploadingLogPhoto}
                  style={{ display: "none" }}
                />
              </label>
              {logPhotoKey && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: "8px 12px", fontSize: "0.82rem" }}
                  onClick={() =>
                    setPhotoPreview({
                      url: `/api/v1/media/${logPhotoKey}`,
                      title: "Attached shift photo",
                    })
                  }
                >
                  <Eye size={14} />
                  <span>Preview photo</span>
                </button>
              )}
            </div>

            <button className="btn" type="submit" disabled={savingLog || uploadingLogPhoto}>
              {savingLog ? "Saving..." : "Record shift log"}
            </button>
          </div>
        </form>

        {shiftLogs.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>Summary &amp; Notes</th>
                  <th>Photo</th>
                </tr>
              </thead>
              <tbody>
                {shiftLogs.map((item) => (
                  <tr key={item.id}>
                    <td className="num" style={{ whiteSpace: "nowrap", fontSize: "0.82rem" }}>
                      {new Date(item.client_occurred_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td>
                      <span
                        className={
                          item.severity === "urgent"
                            ? "badge badge-danger"
                            : item.severity === "warning"
                              ? "badge badge-warn"
                              : "badge badge-muted"
                        }
                      >
                        {item.log_type.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td>
                      <strong>{item.title}</strong>
                      <div className="muted" style={{ fontSize: "0.8rem" }}>
                        {item.location_name ? `${item.location_name} · ` : ""}
                        {item.notes}
                      </div>
                    </td>
                    <td>
                      {item.photo_key ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                          onClick={() =>
                            setPhotoPreview({
                              url: `/api/v1/media/${item.photo_key}`,
                              title: item.title,
                            })
                          }
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </button>
                      ) : (
                        <span className="muted">-</span>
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
        url={photoPreview?.url ?? null}
        title={photoPreview?.title ?? "Photo"}
        onClose={() => setPhotoPreview(null)}
      />
    </div>
  );
}
