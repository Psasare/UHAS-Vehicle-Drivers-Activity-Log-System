import Link from "next/link";
import { formatRoleLabel } from "@/lib/auth/roles";
import type { FullUserProfile } from "@/lib/user-profile";

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "UH";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UserProfileCard({
  profile,
  variant = "full",
  tone = "light",
  showEditLink = true,
  photoVersion,
}: {
  profile: FullUserProfile;
  variant?: "full" | "compact";
  tone?: "light" | "dark";
  showEditLink?: boolean;
  photoVersion?: number | string;
}) {
  const isDark = tone === "dark";
  const isCompact = variant === "compact";
  const isDriver = profile.role === "driver" || Boolean(profile.license_number);
  const photoUrl = profile.passport_photo_key
    ? `/api/v1/media/${profile.passport_photo_key}${photoVersion ? `?v=${photoVersion}` : ""}`
    : null;

  const frameWidth = isCompact ? 68 : 88;
  const frameHeight = isCompact ? 86 : 112;

  const labelColor = isDark ? "rgba(255, 255, 255, 0.68)" : "var(--text-secondary)";
  const valueColor = isDark ? "#ffffff" : "var(--text-primary)";
  const borderColor = isDark ? "rgba(255, 255, 255, 0.16)" : "var(--border-hairline)";

  return (
    <div
      className={isDark ? undefined : "card"}
      style={{
        marginBottom: isDark ? 0 : 18,
        padding: isDark ? 0 : isCompact ? "14px 18px" : "18px 22px",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: isCompact ? 14 : 20,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: isCompact ? 14 : 18,
          flex: "1 1 320px",
          minWidth: 0,
        }}
      >
        <div
          style={{
            width: frameWidth,
            height: frameHeight,
            borderRadius: 12,
            overflow: "hidden",
            flexShrink: 0,
            border: isDark ? "2px solid rgba(243, 236, 24, 0.55)" : "2px solid rgba(2, 60, 20, 0.22)",
            background: isDark
              ? "linear-gradient(155deg, rgba(255,255,255,0.14), rgba(255,255,255,0.06))"
              : "linear-gradient(155deg, #eef8f1, #e2efe6)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: isDark ? "0 8px 20px rgba(0,0,0,0.22)" : "0 4px 12px rgba(2, 60, 20, 0.08)",
          }}
        >
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={`${profile.full_name} passport photo`}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 20%",
                display: "block",
              }}
            />
          ) : (
            <div style={{ textAlign: "center", padding: 6 }}>
              <div
                style={{
                  fontSize: isCompact ? "1.15rem" : "1.4rem",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: isDark ? "#f3ec18" : "#023c14",
                  lineHeight: 1.1,
                }}
              >
                {getInitials(profile.full_name)}
              </div>
              <div
                style={{
                  fontSize: "0.62rem",
                  fontWeight: 600,
                  color: isDark ? "rgba(255,255,255,0.7)" : "var(--text-secondary)",
                  marginTop: 4,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                No photo
              </div>
            </div>
          )}
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="row" style={{ gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
            <span className={isDark ? "badge badge-dark" : profile.role === "supervisory_admin" ? "badge badge-warn" : "badge"}>
              {formatRoleLabel(profile.role)}
            </span>
            {profile.department_name && (
              <span
                className={isDark ? "badge badge-dark" : "badge badge-muted"}
                style={isDark ? { background: "rgba(255,255,255,0.12)", color: "#ffffff", borderColor: "rgba(255,255,255,0.2)" } : undefined}
              >
                {profile.department_name}
              </span>
            )}
          </div>

          <h2
            style={{
              margin: "0 0 8px",
              fontSize: isCompact ? "1.12rem" : "1.35rem",
              fontWeight: 700,
              letterSpacing: "-0.025em",
              color: valueColor,
              lineHeight: 1.2,
            }}
          >
            {profile.full_name}
          </h2>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: isCompact ? "6px 18px" : "8px 22px",
              paddingTop: 6,
              borderTop: `1px solid ${borderColor}`,
              fontSize: "0.82rem",
            }}
          >
            <div>
              <span style={{ color: labelColor, fontWeight: 500 }}>Email: </span>
              <strong style={{ color: valueColor, fontWeight: 600 }}>{profile.email || "Not set"}</strong>
            </div>

            <div>
              <span style={{ color: labelColor, fontWeight: 500 }}>Staff ID: </span>
              <strong style={{ color: valueColor, fontWeight: 600 }}>{profile.staff_id || "Not assigned"}</strong>
            </div>

            {isDriver && (
              <div>
                <span style={{ color: labelColor, fontWeight: 500 }}>Driver License: </span>
                <strong style={{ color: valueColor, fontWeight: 600 }}>
                  {profile.license_number
                    ? `${profile.license_number}${profile.license_class ? ` (Class ${profile.license_class})` : ""}${profile.license_expiry_date ? `, exp. ${profile.license_expiry_date}` : ""}`
                    : "Not recorded"}
                </strong>
              </div>
            )}
          </div>
        </div>
      </div>

      {showEditLink && (
        <div style={{ flexShrink: 0 }}>
          <Link
            href="/profile"
            className={isDark ? "btn btn-hero-ghost" : "btn btn-secondary"}
            style={{ padding: "8px 13px", fontSize: "0.82rem" }}
          >
            {photoUrl ? "Edit profile" : "Upload passport photo"}
          </Link>
        </div>
      )}
    </div>
  );
}
