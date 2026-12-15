"use client";

import { Building2, Camera, Hash, Mail, Phone, ShieldCheck, Trash2 } from "lucide-react";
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
  photoVersion,
  uploadingPhoto = false,
  photoError = null,
  photoSuccess = null,
  onTriggerPhotoUpload,
  onRemovePhoto,
}: {
  profile: FullUserProfile;
  photoVersion?: number | string;
  uploadingPhoto?: boolean;
  photoError?: string | null;
  photoSuccess?: string | null;
  onTriggerPhotoUpload?: () => void;
  onRemovePhoto?: () => void;
}) {
  const isDriver = profile.role === "driver" || Boolean(profile.license_number);
  const photoUrl = profile.passport_photo_key
    ? `/api/v1/media/${profile.passport_photo_key}${photoVersion ? `?v=${photoVersion}` : ""}`
    : null;

  const canManagePhoto = Boolean(onTriggerPhotoUpload);

  return (
    <section className="profile-card" aria-label="Account profile card">
      <div className="profile-card-banner">
        <span className="profile-banner-eyebrow">UHAS Fleet Account</span>
        <span className="profile-status-pill">
          <span className="profile-status-dot" aria-hidden="true" />
          {profile.account_status}
        </span>
      </div>

      <div className="profile-card-body">
        <div className="profile-card-top">
          <div className="profile-avatar-wrap">
            <button
              type="button"
              className="profile-avatar-btn"
              disabled={!canManagePhoto || uploadingPhoto}
              onClick={onTriggerPhotoUpload}
              title={photoUrl ? "Change profile photo" : "Upload profile photo"}
              aria-label={photoUrl ? "Change profile photo" : "Upload profile photo"}
            >
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={profile.full_name}
                  className="profile-avatar-img"
                />
              ) : (
                <span className="profile-avatar-initials">{getInitials(profile.full_name)}</span>
              )}
              {canManagePhoto && (
                <span className="profile-avatar-overlay" aria-hidden="true">
                  <Camera size={22} />
                </span>
              )}
            </button>

            {canManagePhoto && (
              <button
                type="button"
                className="profile-avatar-camera"
                disabled={uploadingPhoto}
                onClick={onTriggerPhotoUpload}
                title={photoUrl ? "Change photo" : "Upload photo"}
                aria-label={photoUrl ? "Change photo" : "Upload photo"}
              >
                <Camera size={15} />
              </button>
            )}
          </div>

          {canManagePhoto && (
            <div className="profile-photo-actions">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "8px 14px", fontSize: "0.84rem" }}
                disabled={uploadingPhoto}
                onClick={onTriggerPhotoUpload}
              >
                <Camera size={15} />
                <span>
                  {uploadingPhoto
                    ? "Uploading..."
                    : photoUrl
                      ? "Change photo"
                      : "Upload photo"}
                </span>
              </button>

              {photoUrl && onRemovePhoto && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    padding: "8px 12px",
                    fontSize: "0.84rem",
                    color: "var(--uhas-danger-600)",
                    borderColor: "var(--uhas-danger-200)",
                  }}
                  disabled={uploadingPhoto}
                  onClick={onRemovePhoto}
                >
                  <Trash2 size={14} />
                  <span>Remove</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="profile-identity">
          <h2 className="profile-name">{profile.full_name}</h2>
          <div className="profile-badges">
            <span className={profile.role === "supervisory_admin" ? "badge badge-warn" : "badge"}>
              {formatRoleLabel(profile.role)}
            </span>
            {profile.department_name && (
              <span className="badge badge-muted">{profile.department_name}</span>
            )}
          </div>
        </div>

        {photoError && (
          <p className="error profile-photo-feedback" style={{ marginBottom: 0 }}>
            {photoError}
          </p>
        )}
        {photoSuccess && (
          <p
            className="profile-photo-feedback"
            style={{ color: "var(--uhas-emerald-600)", marginBottom: 0 }}
          >
            {photoSuccess}
          </p>
        )}

        <div className="profile-meta-grid">
          <div className="profile-meta-item">
            <span className="profile-meta-icon" aria-hidden="true">
              <Mail size={16} />
            </span>
            <div className="profile-meta-content">
              <span className="profile-meta-label">Email</span>
              <span className={profile.email ? "profile-meta-value" : "profile-meta-value profile-meta-value-muted"}>
                {profile.email || "Not set"}
              </span>
            </div>
          </div>

          <div className="profile-meta-item">
            <span className="profile-meta-icon" aria-hidden="true">
              <Hash size={16} />
            </span>
            <div className="profile-meta-content">
              <span className="profile-meta-label">Staff ID</span>
              <span
                className={profile.staff_id ? "profile-meta-value" : "profile-meta-value profile-meta-value-muted"}
                style={profile.staff_id ? { fontFamily: "var(--font-mono)", fontSize: "0.86rem" } : undefined}
              >
                {profile.staff_id || "Not assigned"}
              </span>
            </div>
          </div>

          <div className="profile-meta-item">
            <span className="profile-meta-icon" aria-hidden="true">
              <Phone size={16} />
            </span>
            <div className="profile-meta-content">
              <span className="profile-meta-label">Phone</span>
              <span className={profile.phone_number ? "profile-meta-value" : "profile-meta-value profile-meta-value-muted"}>
                {profile.phone_number || "Not set"}
              </span>
            </div>
          </div>

          <div className="profile-meta-item">
            <span className="profile-meta-icon" aria-hidden="true">
              <Building2 size={16} />
            </span>
            <div className="profile-meta-content">
              <span className="profile-meta-label">Department / Unit</span>
              <span
                className={profile.department_name ? "profile-meta-value" : "profile-meta-value profile-meta-value-muted"}
              >
                {profile.department_name || "Unassigned"}
              </span>
            </div>
          </div>

          {isDriver && (
            <div className="profile-meta-item profile-meta-item-wide">
              <span className="profile-meta-icon" aria-hidden="true">
                <ShieldCheck size={16} />
              </span>
              <div className="profile-meta-content">
                <span className="profile-meta-label">Driver License</span>
                {profile.license_number ? (
                  <span className="profile-meta-value">
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.88rem" }}>
                      {profile.license_number}
                    </span>
                    {profile.license_class && (
                      <span className="profile-meta-sub">Class {profile.license_class}</span>
                    )}
                    {profile.license_expiry_date && (
                      <span className="profile-meta-sub">Expires {profile.license_expiry_date}</span>
                    )}
                  </span>
                ) : (
                  <span className="profile-meta-value profile-meta-value-muted">Not recorded</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
