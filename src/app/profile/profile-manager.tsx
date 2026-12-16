"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { formatRoleLabel } from "@/lib/auth/roles";
import { compressProfilePhoto } from "@/lib/offline/image-compress";
import type { FullUserProfile } from "@/lib/user-profile";
import { SelectMenu } from "@/components/ui/select-menu";
import { UserProfileCard } from "@/components/user-profile-card";

export type UserProfileData = FullUserProfile;

export interface DepartmentOption {
  id: string;
  name: string;
  org_type: string;
}

export function ProfileManager({
  initialProfile,
  departments,
  canEditDepartment,
}: {
  initialProfile: UserProfileData;
  departments: DepartmentOption[];
  canEditDepartment: boolean;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<UserProfileData>(initialProfile);
  const [photoVersion, setPhotoVersion] = useState<number>(1);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSuccess, setPhotoSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState(initialProfile.full_name || "");
  const [phoneNumber, setPhoneNumber] = useState(initialProfile.phone_number || "");
  const [staffId, setStaffId] = useState(initialProfile.staff_id || "");
  const [gender, setGender] = useState(initialProfile.gender || "");
  const [departmentId, setDepartmentId] = useState(initialProfile.department_id || "");

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  async function handlePhotoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setPhotoSuccess(null);

    if (!file.type.startsWith("image/")) {
      setPhotoError("Please select a valid JPEG, PNG, or WebP image.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const compressed = await compressProfilePhoto(file);
      const formData = new FormData();
      formData.append("file", new File([compressed.blob], "profile-photo.jpg", { type: compressed.mimeType }));
      formData.append("purpose", "user_passport");

      const uploadRes = await fetch("/api/v1/media/upload", {
        method: "POST",
        body: formData,
      });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) {
        setPhotoError(uploadData.error || "Could not upload profile photo.");
        return;
      }

      const saveRes = await fetch("/api/v1/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passport_photo_key: uploadData.object_key }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        setPhotoError(saveData.error || "Could not save profile photo.");
        return;
      }

      if (saveData.profile) {
        setProfile(saveData.profile);
      } else {
        setProfile((prev) => ({ ...prev, passport_photo_key: uploadData.object_key }));
      }
      setPhotoVersion((v) => v + 1);
      setPhotoSuccess("Profile photo updated.");
      router.refresh();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not process profile photo.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleRemovePhoto() {
    setPhotoError(null);
    setPhotoSuccess(null);
    setUploadingPhoto(true);
    try {
      const saveRes = await fetch("/api/v1/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passport_photo_key: null }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        setPhotoError(saveData.error || "Could not remove profile photo.");
        return;
      }
      if (saveData.profile) {
        setProfile(saveData.profile);
      } else {
        setProfile((prev) => ({ ...prev, passport_photo_key: null }));
      }
      setPhotoVersion((v) => v + 1);
      setPhotoSuccess("Profile photo removed.");
      router.refresh();
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setSavingProfile(true);

    try {
      const payload: Record<string, unknown> = {
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim() || null,
        staff_id: staffId.trim() || null,
        gender: gender || null,
      };
      if (canEditDepartment) {
        payload.department_id = departmentId || null;
      }

      const res = await fetch("/api/v1/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error || "Could not update profile.");
        return;
      }

      if (data.profile) {
        setProfile(data.profile);
      }
      setProfileSuccess("Personal details updated.");
      router.refresh();
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: revokeOthers,
      });
      if (result.error) {
        setPasswordError(result.error.message || "Could not change password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Password updated successfully.");
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="profile-layout">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handlePhotoFileChange}
        style={{ display: "none" }}
      />

      <div className="profile-card-col">
        <UserProfileCard
          profile={profile}
          photoVersion={photoVersion}
          uploadingPhoto={uploadingPhoto}
          photoError={photoError}
          photoSuccess={photoSuccess}
          onTriggerPhotoUpload={() => fileInputRef.current?.click()}
          onRemovePhoto={handleRemovePhoto}
        />
      </div>

      <div className="profile-forms-col">
        <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Personal details</h2>
            <p className="muted" style={{ margin: 0 }}>
              Account role: <strong>{formatRoleLabel(profile.role)}</strong> &middot; Status:{" "}
              <strong>{profile.account_status}</strong>
            </p>
          </div>
          <span className="badge">{formatRoleLabel(profile.role)}</span>
        </div>

        <form onSubmit={handleProfileSubmit}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="p-name">Full Name</label>
              <input
                id="p-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="p-email">Email Address</label>
              <input id="p-email" value={profile.email || ""} disabled />
            </div>

            <div className="field">
              <label htmlFor="p-phone">Phone Number</label>
              <input
                id="p-phone"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="p-staff">Staff ID</label>
              <input
                id="p-staff"
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="p-gender">Gender</label>
              <SelectMenu
                id="p-gender"
                value={gender}
                onChange={setGender}
                options={[
                  { value: "", label: "Not specified" },
                  { value: "male", label: "Male" },
                  { value: "female", label: "Female" },
                  { value: "other", label: "Other" },
                  { value: "prefer_not_to_say", label: "Prefer not to say" },
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor="p-dept">Department / Unit</label>
              {canEditDepartment ? (
                <SelectMenu
                  id="p-dept"
                  value={departmentId}
                  onChange={setDepartmentId}
                  options={[
                    { value: "", label: "Unassigned" },
                    ...departments.map((d) => ({
                      value: d.id,
                      label: `${d.name} (${d.org_type})`,
                    })),
                  ]}
                />
              ) : (
                <input id="p-dept" value={profile.department_name || "Unassigned"} disabled />
              )}
            </div>
          </div>

          {profile.license_number && (
            <p className="muted" style={{ marginTop: 4, marginBottom: 14, fontSize: "0.84rem" }}>
              Driver License: <strong>{profile.license_number}</strong> (Class {profile.license_class},{" "}
              expires {profile.license_expiry_date})
            </p>
          )}

          {profileError && <p className="error">{profileError}</p>}
          {profileSuccess && (
            <p style={{ color: "var(--uhas-emerald-600)", fontWeight: 600, marginBottom: 12 }}>{profileSuccess}</p>
          )}

          <button className="btn" type="submit" disabled={savingProfile}>
            {savingProfile ? "Saving changes..." : "Save personal details"}
          </button>
        </form>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0, marginBottom: 6 }}>Change password</h2>
        <p className="muted" style={{ marginTop: 0, marginBottom: 16 }}>
          Enter your current password and choose a new password of at least 8 characters.
        </p>

        <form onSubmit={handlePasswordSubmit}>
          <div className="field">
            <label htmlFor="pw-current">Current Password</label>
            <div className="password-input-wrap">
              <input
                id="pw-current"
                type={showCurrentPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                title={showCurrentPassword ? "Hide password" : "Show password"}
              >
                {showCurrentPassword ? <EyeOff size={18} strokeWidth={1.9} /> : <Eye size={18} strokeWidth={1.9} />}
              </button>
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="pw-new">New Password</label>
              <div className="password-input-wrap">
                <input
                  id="pw-new"
                  type={showNewPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                  title={showNewPassword ? "Hide password" : "Show password"}
                >
                  {showNewPassword ? <EyeOff size={18} strokeWidth={1.9} /> : <Eye size={18} strokeWidth={1.9} />}
                </button>
              </div>
            </div>
            <div className="field">
              <label htmlFor="pw-confirm">Confirm New Password</label>
              <div className="password-input-wrap">
                <input
                  id="pw-confirm"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  title={showConfirmPassword ? "Hide password" : "Show password"}
                >
                  {showConfirmPassword ? <EyeOff size={18} strokeWidth={1.9} /> : <Eye size={18} strokeWidth={1.9} />}
                </button>
              </div>
            </div>
          </div>

          <label className="row" style={{ gap: 8, marginBottom: 14, fontSize: "0.86rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={revokeOthers}
              onChange={(e) => setRevokeOthers(e.target.checked)}
            />
            Sign out of other active sessions after changing password
          </label>

          {passwordError && <p className="error">{passwordError}</p>}
          {passwordSuccess && (
            <p style={{ color: "var(--uhas-emerald-600)", fontWeight: 600, marginBottom: 12 }}>{passwordSuccess}</p>
          )}

          <button className="btn" type="submit" disabled={savingPassword}>
            {savingPassword ? "Updating password..." : "Update password"}
          </button>
        </form>
      </div>
      </div>
    </div>
  );
}
