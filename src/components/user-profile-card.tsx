"use client";

import { Building2, Camera, Hash, Mail, Phone, ShieldCheck } from "lucide-react";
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
  const isActive = profile.account_status === "active";
  const canManagePhoto = Boolean(onTriggerPhotoUpload);

  return (
    <section className="profile-card" aria-label="Profile card">
      <div className="profile-card-topbar">
        <span className="profile-card-brand">UHAS Fleet</span>
        <span
          className={
            isActive ? "profile-card-status" : "profile-card-status profile-card-status-muted"
          }
        >
          <span className="profile-card-status-dot" aria-hidden="true" />
          {profile.account_status}
        </span>
      </div>

      <div className="profile-avatar-wrap">
        <button
          type="button"
          className="profile-avatar-ring"
          disabled={!canManagePhoto || uploadingPhoto}
          onClick={onTriggerPhotoUpload}
          title={photoUrl ? "Change profile photo" : "Upload profile photo"}
          aria-label={photoUrl ? "Change profile photo" : "Upload profile photo"}
        >
          <span className="profile-avatar-inner">
            {photoUrl ? (
              <img src={photoUrl} alt={profile.full_name} className="profile-avatar-img" />
            ) : (
              <span className="profile-avatar-initials">{getInitials(profile.full_name)}</span>
            )}
          </span>
        </button>

        <span
          className={isActive ? "profile-online-dot" : "profile-online-dot profile-online-dot-muted"}
          title={`Status: ${profile.account_status}`}
          aria-label={`Account status: ${profile.account_status}`}
        />
      </div>

      <h2 className="profile-name">{profile.full_name}</h2>

      <div className="profile-pills">
        <span
          className={
            profile.role === "supervisory_admin"
              ? "profile-pill profile-pill-super"
              : "profile-pill profile-pill-role"
          }
        >
          {formatRoleLabel(profile.role)}
        </span>

        {profile.department_name && (
          <span className="profile-pill">{profile.department_name}</span>
        )}
      </div>

      <div className="profile-info-sheet">
        <div className="profile-info-row">
          <span className="profile-info-key">
            <Mail size={14} aria-hidden="true" />
            Email
          </span>
          <span
            className={
              profile.email ? "profile-info-val" : "profile-info-val profile-info-val-muted"
            }
          >
            {profile.email || "Not set"}
          </span>
        </div>

        <div className="profile-info-row">
          <span className="profile-info-key">
            <Hash size={14} aria-hidden="true" />
            Staff ID
          </span>
          <span
            className={
              profile.staff_id
                ? "profile-info-val profile-info-val-mono"
                : "profile-info-val profile-info-val-muted"
            }
          >
            {profile.staff_id || "Not assigned"}
          </span>
        </div>

        <div className="profile-info-row">
          <span className="profile-info-key">
            <Phone size={14} aria-hidden="true" />
            Phone
          </span>
          <span
            className={
              profile.phone_number ? "profile-info-val" : "profile-info-val profile-info-val-muted"
            }
          >
            {profile.phone_number || "Not set"}
          </span>
        </div>

        <div className="profile-info-row">
          <span className="profile-info-key">
            <Building2 size={14} aria-hidden="true" />
            Unit
          </span>
          <span
            className={
              profile.department_name
                ? "profile-info-val"
                : "profile-info-val profile-info-val-muted"
            }
          >
            {profile.department_name || "Unassigned"}
          </span>
        </div>

        {isDriver && (
          <div className="profile-info-row">
            <span className="profile-info-key">
              <ShieldCheck size={14} aria-hidden="true" />
              License
            </span>
            {profile.license_number ? (
              <span className="profile-info-val profile-info-val-mono">
                {profile.license_number}
                {(profile.license_class || profile.license_expiry_date) && (
                  <span className="profile-info-sub">
                    {[
                      profile.license_class ? `Class ${profile.license_class}` : null,
                      profile.license_expiry_date ? `Exp ${profile.license_expiry_date}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
            ) : (
              <span className="profile-info-val profile-info-val-muted">Not recorded</span>
            )}
          </div>
        )}
      </div>

      {canManagePhoto && (
        <>
          <button
            type="button"
            className="profile-cta-btn"
            disabled={uploadingPhoto}
            onClick={onTriggerPhotoUpload}
          >
            <span>
              {uploadingPhoto
                ? "Uploading photo..."
                : photoUrl
                  ? "Change Photo"
                  : "Upload Photo"}
            </span>
            <Camera size={16} />
          </button>

          {photoUrl && onRemovePhoto && (
            <button
              type="button"
              className="profile-remove-link"
              disabled={uploadingPhoto}
              onClick={onRemovePhoto}
            >
              Remove photo
            </button>
          )}
        </>
      )}

      {photoError && <p className="error profile-photo-feedback">{photoError}</p>}
      {photoSuccess && (
        <p className="profile-photo-feedback" style={{ color: "var(--uhas-emerald-600)" }}>
          {photoSuccess}
        </p>
      )}
    </section>
  );
}
