"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildGoogleMapsEmbedUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsRouteUrl,
  isValidLatLng,
  UHAS_DEFAULT_CENTER,
  type LatLngPoint,
} from "@/lib/google-maps";

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  tone?: "campus" | "start" | "end" | "live" | "selected";
  radiusMeters?: number;
}

export interface MapRouteLine {
  id: string;
  points: LatLngPoint[];
  color?: string;
}

interface GoogleMapCanvasProps {
  center?: LatLngPoint;
  zoom?: number;
  height?: number;
  markers?: MapMarkerItem[];
  routes?: MapRouteLine[];
  pickerPoint?: LatLngPoint | null;
  pickerRadiusMeters?: number;
  onPickPoint?: (point: LatLngPoint) => void;
  onSelectMarker?: (markerId: string) => void;
  title?: string;
}

type GoogleMapsApi = {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
      setCenter: (pos: LatLngPoint) => void;
      setZoom: (z: number) => void;
      setMapTypeId: (id: string) => void;
      fitBounds: (bounds: unknown, padding?: number) => void;
      addListener: (event: string, fn: (e: { latLng?: { lat: () => number; lng: () => number } }) => void) => {
        remove: () => void;
      };
    };
    Marker: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown) => void;
      addListener: (event: string, fn: (e?: { latLng?: { lat: () => number; lng: () => number } }) => void) => void;
    };
    Circle: new (opts: Record<string, unknown>) => { setMap: (map: unknown) => void };
    Polyline: new (opts: Record<string, unknown>) => { setMap: (map: unknown) => void };
    InfoWindow: new (opts?: Record<string, unknown>) => {
      setContent: (html: string) => void;
      open: (opts: Record<string, unknown>) => void;
      close: () => void;
    };
    LatLngBounds: new () => {
      extend: (pt: LatLngPoint) => void;
      isEmpty: () => boolean;
    };
    SymbolPath: { CIRCLE: unknown };
  };
};

let googleMapsLoaderPromise: Promise<GoogleMapsApi> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<GoogleMapsApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Window unavailable"));
  }
  const win = window as unknown as { google?: GoogleMapsApi };
  if (win.google?.maps) {
    return Promise.resolve(win.google);
  }
  if (googleMapsLoaderPromise) {
    return googleMapsLoaderPromise;
  }

  googleMapsLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-uhas-gmaps='1']");
    if (existing) {
      existing.addEventListener("load", () => {
        if (win.google?.maps) resolve(win.google);
        else reject(new Error("Google Maps failed to initialize."));
      });
      existing.addEventListener("error", () => reject(new Error("Could not load Google Maps script.")));
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.uhasGmaps = "1";
    script.onload = () => {
      if (win.google?.maps) resolve(win.google);
      else reject(new Error("Google Maps SDK did not expose window.google.maps."));
    };
    script.onerror = () => {
      googleMapsLoaderPromise = null;
      reject(new Error("Could not load Google Maps JavaScript API."));
    };
    document.head.appendChild(script);
  });

  return googleMapsLoaderPromise;
}

const TONE_COLOR: Record<NonNullable<MapMarkerItem["tone"]>, string> = {
  campus: "#023C14",
  start: "#0E743B",
  end: "#B91C1C",
  live: "#D4B106",
  selected: "#1D4ED8",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function GoogleMapCanvas({
  center,
  zoom = 15,
  height = 380,
  markers = [],
  routes = [],
  pickerPoint = null,
  pickerRadiusMeters,
  onPickPoint,
  onSelectMarker,
  title = "Google Maps",
}: GoogleMapCanvasProps) {
  const apiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();
  const [mapView, setMapView] = useState<"roadmap" | "hybrid">("roadmap");
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<InstanceType<GoogleMapsApi["maps"]["Map"]> | null>(null);
  const infoWindowRef = useRef<InstanceType<GoogleMapsApi["maps"]["InfoWindow"]> | null>(null);
  const overlaysRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);
  const onPickRef = useRef(onPickPoint);
  const onSelectMarkerRef = useRef(onSelectMarker);

  useEffect(() => {
    onPickRef.current = onPickPoint;
    onSelectMarkerRef.current = onSelectMarker;
  }, [onPickPoint, onSelectMarker]);

  const effectiveCenter = useMemo<LatLngPoint>(() => {
    if (pickerPoint && isValidLatLng(pickerPoint.lat, pickerPoint.lng)) return pickerPoint;
    if (center && isValidLatLng(center.lat, center.lng)) return center;
    if (markers.length > 0 && isValidLatLng(markers[0].lat, markers[0].lng)) {
      return { lat: markers[0].lat, lng: markers[0].lng };
    }
    if (routes.length > 0 && routes[0].points.length > 0) {
      return routes[0].points[0];
    }
    return UHAS_DEFAULT_CENTER;
  }, [center, markers, pickerPoint, routes]);

  const primaryRoute = routes.find((r) => r.points.length >= 2) ?? null;

  const externalGoogleMapsUrl = useMemo(() => {
    if (primaryRoute) {
      const origin = primaryRoute.points[0];
      const destination = primaryRoute.points[primaryRoute.points.length - 1];
      const middle = primaryRoute.points.slice(1, -1);
      return buildGoogleMapsRouteUrl(origin, destination, middle);
    }
    return buildGoogleMapsPinUrl(effectiveCenter.lat, effectiveCenter.lng);
  }, [effectiveCenter, primaryRoute]);

  // Initialize Google Maps JS API when API key is configured
  useEffect(() => {
    if (!apiKey || !mapContainerRef.current) return;
    let cancelled = false;
    let clickListener: { remove: () => void } | null = null;

    loadGoogleMapsScript(apiKey)
      .then((googleApi) => {
        if (cancelled || !mapContainerRef.current) return;
        if (!mapInstanceRef.current) {
          mapInstanceRef.current = new googleApi.maps.Map(mapContainerRef.current, {
            center: effectiveCenter,
            zoom,
            mapTypeId: mapView,
            streetViewControl: false,
            fullscreenControl: true,
            mapTypeControl: false,
          });
          infoWindowRef.current = new googleApi.maps.InfoWindow();
        }
        clickListener = mapInstanceRef.current.addListener("click", (e) => {
          if (!onPickRef.current || !e.latLng) return;
          onPickRef.current({
            lat: Number(e.latLng.lat().toFixed(6)),
            lng: Number(e.latLng.lng().toFixed(6)),
          });
        });
        setSdkError(null);
        setSdkReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setSdkError(err instanceof Error ? err.message : "Could not load Google Maps SDK.");
          setSdkReady(false);
        }
      });

    return () => {
      cancelled = true;
      clickListener?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // Update map type when toggled
  useEffect(() => {
    if (!sdkReady || !mapInstanceRef.current) return;
    mapInstanceRef.current.setMapTypeId(mapView);
  }, [mapView, sdkReady]);

  // Sync markers, circles, polylines, and picker pin onto Google Maps
  useEffect(() => {
    if (!sdkReady || !mapInstanceRef.current) return;
    const win = window as unknown as { google?: GoogleMapsApi };
    const googleApi = win.google;
    if (!googleApi?.maps) return;

    const map = mapInstanceRef.current;
    const infoWindow = infoWindowRef.current;

    for (const overlay of overlaysRef.current) {
      overlay.setMap(null);
    }
    overlaysRef.current = [];

    const bounds = new googleApi.maps.LatLngBounds();
    let boundsCount = 0;

    for (const m of markers) {
      if (!isValidLatLng(m.lat, m.lng)) continue;
      const pos = { lat: m.lat, lng: m.lng };
      const fillColor = TONE_COLOR[m.tone ?? "campus"];
      const marker = new googleApi.maps.Marker({
        map,
        position: pos,
        title: m.title,
        icon: {
          path: googleApi.maps.SymbolPath.CIRCLE,
          scale: m.tone === "selected" || m.tone === "live" ? 9 : 7,
          fillColor,
          fillOpacity: 1,
          strokeColor: "#FFFFFF",
          strokeWeight: 2,
        },
      });
      marker.addListener("click", () => {
        if (infoWindow) {
          infoWindow.setContent(
            `<div style="font-family:Montserrat,sans-serif;padding:2px 4px;color:#0E1B13;">
              <strong style="font-size:13px;">${escapeHtml(m.title)}</strong>
              ${m.subtitle ? `<div style="font-size:12px;color:#4C6154;margin-top:2px;">${escapeHtml(m.subtitle)}</div>` : ""}
              <div style="font-size:11px;color:#5D6E64;margin-top:4px;">${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}</div>
            </div>`
          );
          infoWindow.open({ anchor: marker, map });
        }
        onSelectMarkerRef.current?.(m.id);
      });
      overlaysRef.current.push(marker);
      bounds.extend(pos);
      boundsCount++;

      if (m.radiusMeters && m.radiusMeters > 0) {
        const circle = new googleApi.maps.Circle({
          map,
          center: pos,
          radius: m.radiusMeters,
          fillColor: "#0E743B",
          fillOpacity: 0.12,
          strokeColor: "#0E743B",
          strokeOpacity: 0.55,
          strokeWeight: 1.5,
          clickable: false,
        });
        overlaysRef.current.push(circle);
      }
    }

    for (const route of routes) {
      const validPoints = route.points.filter((pt) => isValidLatLng(pt.lat, pt.lng));
      if (validPoints.length < 2) continue;
      const line = new googleApi.maps.Polyline({
        map,
        path: validPoints,
        geodesic: true,
        strokeColor: route.color || "#0E743B",
        strokeOpacity: 0.9,
        strokeWeight: 4,
      });
      overlaysRef.current.push(line);
      for (const pt of validPoints) {
        bounds.extend(pt);
        boundsCount++;
      }
    }

    if (pickerPoint && isValidLatLng(pickerPoint.lat, pickerPoint.lng)) {
      const pin = new googleApi.maps.Marker({
        map,
        position: pickerPoint,
        draggable: Boolean(onPickRef.current),
        title: "Selected campus point",
      });
      if (onPickRef.current) {
        pin.addListener("dragend", (e) => {
          if (!e?.latLng || !onPickRef.current) return;
          onPickRef.current({
            lat: Number(e.latLng.lat().toFixed(6)),
            lng: Number(e.latLng.lng().toFixed(6)),
          });
        });
      }
      overlaysRef.current.push(pin);
      bounds.extend(pickerPoint);
      boundsCount++;

      if (pickerRadiusMeters && pickerRadiusMeters > 0) {
        const circle = new googleApi.maps.Circle({
          map,
          center: pickerPoint,
          radius: pickerRadiusMeters,
          fillColor: "#D4B106",
          fillOpacity: 0.16,
          strokeColor: "#023C14",
          strokeOpacity: 0.75,
          strokeWeight: 2,
          clickable: false,
        });
        overlaysRef.current.push(circle);
      }
    }

    if (pickerPoint && isValidLatLng(pickerPoint.lat, pickerPoint.lng)) {
      map.setCenter(pickerPoint);
      map.setZoom(Math.max(zoom, 15));
    } else if (boundsCount > 1 && !bounds.isEmpty()) {
      map.fitBounds(bounds, 48);
    } else {
      map.setCenter(effectiveCenter);
      map.setZoom(zoom);
    }
  }, [effectiveCenter, markers, pickerPoint, pickerRadiusMeters, routes, sdkReady, zoom]);

  const useJsApi = Boolean(apiKey) && !sdkError;
  const embedSrc = buildGoogleMapsEmbedUrl(
    effectiveCenter.lat,
    effectiveCenter.lng,
    zoom,
    mapView === "hybrid" ? "k" : "m"
  );

  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-md)",
        overflow: "hidden",
        background: "var(--surface)",
      }}
    >
      <div
        className="row"
        style={{
          justifyContent: "space-between",
          padding: "10px 14px",
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-surface-subtle)",
          gap: 10,
        }}
      >
        <div className="row" style={{ gap: 8 }}>
          <strong style={{ fontSize: "0.9rem" }}>{title}</strong>
          <span className="badge" style={{ fontSize: "0.72rem" }}>
            {useJsApi ? "Google Maps Interactive" : "Google Maps"}
          </span>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "5px 10px", fontSize: "0.78rem" }}
            onClick={() => setMapView((v) => (v === "roadmap" ? "hybrid" : "roadmap"))}
          >
            {mapView === "roadmap" ? "Satellite view" : "Road map"}
          </button>
          <a
            href={externalGoogleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
            style={{ padding: "5px 10px", fontSize: "0.78rem" }}
          >
            {primaryRoute ? "Open route in Google Maps" : "Open in Google Maps"}
          </a>
        </div>
      </div>

      {useJsApi ? (
        <div ref={mapContainerRef} style={{ width: "100%", height }} />
      ) : (
        <iframe
          title={title}
          src={embedSrc}
          style={{ width: "100%", height, border: 0, display: "block" }}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      )}
    </div>
  );
}
