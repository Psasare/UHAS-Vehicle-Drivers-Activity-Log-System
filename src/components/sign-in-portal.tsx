"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { ADMIN_PORTAL_ROLES, formatRoleLabel } from "@/lib/auth/roles";
import { PortalStyles } from "@/components/portal-styles";
import { clearTabSessionMarker, markTabSessionActive } from "@/components/session-tab-guard";

type PortalId = "driver" | "oversight" | "it_admin";

interface PortalDefinition {
  id: PortalId;
  title: string;
  cardSubtitle: string;
  formHeading: string;
  placeholderEmail: string;
}

const PORTALS: PortalDefinition[] = [
  {
    id: "driver",
    title: "Driver",
    cardSubtitle: "Daily shifts, runs, fuel & car expenses",
    formHeading: "Driver Sign In",
    placeholderEmail: "driver@uhas.edu.gh",
  },
  {
    id: "oversight",
    title: "Fleet & Department",
    cardSubtitle: "Manage vehicles, approvals & reports",
    formHeading: "Fleet & Department Sign In",
    placeholderEmail: "officer@uhas.edu.gh",
  },
  {
    id: "it_admin",
    title: "IT Admin",
    cardSubtitle: "User accounts, campus points & setup",
    formHeading: "IT Admin Sign In",
    placeholderEmail: "admin@uhas.edu.gh",
  },
];

function PortalIcon({ id, size = 24 }: { id: PortalId; size?: number }) {
  if (id === "driver") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="2.2" />
        <path d="M5.5 10h13M12 14.2V21" />
      </svg>
    );
  }
  if (id === "oversight") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="9.5" cy="7.5" r="3.5" />
        <path d="M3.5 19.5a6 6 0 0 1 12 0" />
        <path d="M16 11.5l2 2 3.5-3.5" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function parseQueryPortal(raw: string | null): PortalId | null {
  if (raw === "driver") return "driver";
  if (raw === "oversight" || raw === "fleet" || raw === "officer") return "oversight";
  if (raw === "it_admin" || raw === "admin") return "it_admin";
  return null;
}

export function SignInPortal() {
  const searchParams = useSearchParams();
  const initialFromQuery = parseQueryPortal(searchParams.get("role"));

  const [selectedPortal, setSelectedPortal] = useState<PortalId | null>(initialFromQuery);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const parsed = parseQueryPortal(searchParams.get("role"));
    if (parsed) setSelectedPortal(parsed);
  }, [searchParams]);

  function selectPortal(next: PortalId | null) {
    setSelectedPortal(next);
    setError(null);
    if (next === null) {
      setPassword("");
    }
    if (typeof window !== "undefined") {
      const nextUrl = next ? `/auth/sign-in?role=${next}` : "/auth/sign-in";
      window.history.replaceState(null, "", nextUrl);
    }
  }

  const activePortal = PORTALS.find((p) => p.id === selectedPortal) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activePortal) return;

    setError(null);
    setPending(true);

    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(result.error.message || "Invalid email or password.");
        return;
      }

      const bootRes = await fetch("/api/v1/driver/bootstrap", { cache: "no-store" });
      if (!bootRes.ok) {
        const bootErr = await bootRes.json().catch(() => null);
        clearTabSessionMarker();
        await authClient.signOut().catch(() => {});
        setError(bootErr?.error || "Account is disabled or unavailable.");
        return;
      }

      const bootData = await bootRes.json();
      const userRole: string = bootData?.driver?.role || "driver";

      if (activePortal.id === "it_admin" && userRole !== "it_admin" && userRole !== "supervisory_admin") {
        clearTabSessionMarker();
        await authClient.signOut().catch(() => {});
        setError(
          `This account is assigned as ${formatRoleLabel(userRole)}. Go back and choose your assigned portal.`
        );
        return;
      }

      if (activePortal.id === "oversight" && !ADMIN_PORTAL_ROLES.has(userRole)) {
        clearTabSessionMarker();
        await authClient.signOut().catch(() => {});
        setError("This account is assigned as a Driver. Go back and select the Driver portal.");
        return;
      }

      const signedInAuthUserId: string | null =
        (result.data as { user?: { id?: string } } | null)?.user?.id ||
        bootData?.driver?.auth_user_id ||
        (await authClient.getSession().catch(() => null))?.data?.user?.id ||
        null;

      if (signedInAuthUserId) {
        markTabSessionActive(signedInAuthUserId);
      }

      let destination = "/driver";
      if (activePortal.id === "it_admin") {
        destination = "/admin";
      } else if (activePortal.id === "oversight") {
        destination =
          userRole === "fleet_officer" || userRole === "it_admin" || userRole === "supervisory_admin"
            ? "/admin"
            : "/dashboard";
      }

      window.location.assign(destination);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="portal-page">
      <PortalStyles />
      <div className="portal-bg" aria-hidden="true" />
      <div className="portal-scrim" aria-hidden="true" />

      {!activePortal ? (
        <div className="portal-inner">
          <div className="portal-institution">
            <Link href="/" className="portal-crest-link" aria-label="Back to UHAS home">
              <img
                src="/images/uhas-crest.png"
                alt="University of Health and Allied Sciences Crest"
                width={86}
                height={86}
                className="portal-crest-img"
              />
            </Link>
            <div className="portal-brand-row">
              <span className="portal-brand-rule portal-brand-rule-left" aria-hidden="true" />
              <h1 className="portal-univ-title">UHAS FLEET OPERATIONS</h1>
              <span className="portal-brand-rule portal-brand-rule-right" aria-hidden="true" />
            </div>
            <p className="portal-univ-sub">Select your portal access level</p>
          </div>

          <div className="portal-chooser-stage">
            <div className="portal-card-grid" role="list" aria-label="Sign-in role portals">
              {PORTALS.map((portal) => (
                <button
                  key={portal.id}
                  type="button"
                  className="portal-role-card"
                  onClick={() => selectPortal(portal.id)}
                >
                  <span className="portal-icon-circle">
                    <PortalIcon id={portal.id} />
                  </span>
                  <span className="portal-role-title">{portal.title}</span>
                  <span className="portal-role-desc">{portal.cardSubtitle}</span>
                </button>
              ))}
            </div>

            <p className="portal-foot-note">
              <Link href="/">Back to home</Link>
            </p>
          </div>
        </div>
      ) : (
        <div className="portal-simple-wrap" key={activePortal.id}>
          <div className="portal-simple-card">
            <button type="button" className="portal-back-link" onClick={() => selectPortal(null)}>
              &larr; Back
            </button>

            <div className="portal-simple-head">
              <img
                src="/images/uhas-crest.png"
                alt="UHAS Crest"
                width={54}
                height={54}
                className="portal-simple-crest"
              />
              <h1>{activePortal.formHeading}</h1>
              <p>Enter your assigned UHAS email and password.</p>
            </div>

            <form onSubmit={handleSubmit} className="portal-auth-form">
              <div className="portal-field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={activePortal.placeholderEmail}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="portal-field">
                <div className="portal-label-row">
                  <label htmlFor="password">Password</label>
                  <Link href="/auth/reset-password" className="portal-forgot-link">
                    Forgot password?
                  </Link>
                </div>
                <div className="portal-input-wrap">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: 64 }}
                  />
                  <button
                    type="button"
                    className="portal-toggle-pw"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              {error && (
                <div className="portal-error-box" role="alert">
                  {error}
                </div>
              )}

              <button className="portal-submit-btn" type="submit" disabled={pending}>
                {pending ? "Signing in..." : "Sign in"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
