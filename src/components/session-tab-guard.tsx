"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { TAB_SESSION_STORAGE_KEY } from "@/lib/auth/session-tab";
import { clearOfflineData } from "@/lib/offline/db";

export function markTabSessionActive(authUserId: string): void {
  try {
    window.sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, authUserId);
    document.documentElement.removeAttribute("data-session-locking");
  } catch {
    // sessionStorage unavailable
  }
}

export function clearTabSessionMarker(): void {
  try {
    window.sessionStorage.removeItem(TAB_SESSION_STORAGE_KEY);
  } catch {
    // sessionStorage unavailable
  }
}

function readTabSessionMarker(): string | null {
  try {
    return window.sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function SessionTabGuard({ serverAuthUserId }: { serverAuthUserId: string | null }) {
  const [signingOut, setSigningOut] = useState(false);
  const triggeredRef = useRef(false);

  async function enforceFreshTabSignOut() {
    if (triggeredRef.current) return;
    triggeredRef.current = true;
    setSigningOut(true);

    try {
      document.documentElement.setAttribute("data-session-locking", "1");
    } catch {
      // ignore
    }

    clearTabSessionMarker();

    try {
      await clearOfflineData().catch(() => {});
      const signOutRes = await fetch("/api/auth/sign-out", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "x-uhas-signout-reason": "fresh_tab_auto_signout",
        },
        body: "{}",
      }).catch(() => null);
      if (!signOutRes?.ok) {
        await authClient.signOut().catch(() => {});
      }
    } finally {
      const path = window.location.pathname;
      if (path === "/") {
        window.location.replace("/");
      } else {
        window.location.replace("/auth/sign-in");
      }
    }
  }

  useLayoutEffect(() => {
    if (!serverAuthUserId) {
      clearTabSessionMarker();
      document.documentElement.removeAttribute("data-session-locking");
      return;
    }

    const tabMarker = readTabSessionMarker();
    if (tabMarker !== serverAuthUserId) {
      void enforceFreshTabSignOut();
      return;
    }

    document.documentElement.removeAttribute("data-session-locking");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverAuthUserId]);

  // Also protect against browser Back/Forward cache (bfcache) restoring a protected page after sign-out
  useEffect(() => {
    if (!serverAuthUserId) return;

    function handlePageShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      const tabMarker = readTabSessionMarker();
      if (tabMarker !== serverAuthUserId) {
        void enforceFreshTabSignOut();
      }
    }

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverAuthUserId]);

  if (!signingOut) return null;

  return (
    <div
      data-session-lock-screen="1"
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        background: "#f7faf8",
        color: "#023c14",
        fontFamily: "var(--font-montserrat), system-ui, sans-serif",
        padding: 24,
        textAlign: "center",
      }}
    >
      <img
        src="/images/uhas-crest.png"
        alt="UHAS Crest"
        width={64}
        height={64}
        style={{ objectFit: "contain" }}
      />
      <h1 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700, letterSpacing: "-0.02em" }}>
        Securing your UHAS session
      </h1>
      <p style={{ margin: 0, fontSize: "0.9rem", color: "#4c6154", maxWidth: 380 }}>
        Signing out the previous session before opening a fresh tab...
      </p>
    </div>
  );
}
