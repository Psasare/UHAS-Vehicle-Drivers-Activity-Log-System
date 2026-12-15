"use client";

import { Camera } from "lucide-react";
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
            {canManagePhoto && (
              <span className="profile-avatar-overlay" aria-hidden="true">
                <Camera size={24} />
              </span>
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

        {profile.staff_id && (
          <span className="profile-pill">{profile.staff_id}</span>
        )}
      </div>

      <div className="profile-details">
        <p className="profile-detail-primary">{profile.email || "No email on file"}</p>

        {profile.phone_number && (
          <p className="profile-detail-secondary">{profile.phone_number}</p>
        )}

        {isDriver && (
          <div className="profile-license-line">
            {profile.license_number ? (
              <>
                License {profile.license_number}
                {profile.license_class ? ` · Class ${profile.license_class}` : ""}
                {profile.license_expiry_date ? ` · Exp ${profile.license_expiry_date}` : ""}
              </>
            ) : (
              "Driver license not recorded"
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
