"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Pencil, Trash2, Unlock, UserCog, X } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";
import type { UserRole } from "@/lib/auth/rbac";
import { PROTECTED_ADMIN_ROLES, ROLE_LABELS } from "@/lib/auth/roles";

export interface AdminUserItem {
  id: string;
  auth_user_id: string | null;
  staff_id: string | null;
  phone_number: string | null;
  email: string | null;
  full_name: string;
  gender: string | null;
  role: UserRole;
  department_id: string | null;
  department_name: string | null;
  account_status: string;
  is_disabled: boolean;
  license_number: string | null;
  license_class: string | null;
  license_expiry_date: string | null;
  created_at: string;
}

export interface DepartmentOption {
  id: string;
  name: string;
  org_type: string;
}

function generateStrongPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export function UsersManager({
  initialUsers,
  departments,
  currentUserId,
  currentUserRole,
}: {
  initialUsers: AdminUserItem[];
  departments: DepartmentOption[];
  currentUserId: string;
  currentUserRole: UserRole;
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [roleFilter, setRoleFilter] = useState<"all" | "admins" | "drivers" | "oversight">("all");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
  } | null>(null);

  // Create account form state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("driver");
  const [departmentId, setDepartmentId] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [staffId, setStaffId] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [licenseClass, setLicenseClass] = useState("");
  const [licenseExpiryDate, setLicenseExpiryDate] = useState("");

  // Inline edit user personal details state
  const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editStaffId, setEditStaffId] = useState("");
  const [editGender, setEditGender] = useState("");
  const [editDeptId, setEditDeptId] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [editLicNumber, setEditLicNumber] = useState("");
  const [editLicClass, setEditLicClass] = useState("");
  const [editLicExpiry, setEditLicExpiry] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline remove account confirmation state
  const [confirmRemoveUser, setConfirmRemoveUser] = useState<AdminUserItem | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Inline temporary password reset state
  const [resettingUser, setResettingUser] = useState<AdminUserItem | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [savingReset, setSavingReset] = useState(false);
  const [resetBanner, setResetBanner] = useState<{
    fullName: string;
    email: string;
    password: string;
    provisionedNewLogin: boolean;
  } | null>(null);
  const [search, setSearch] = useState("");

  const isSupervisoryAdmin = currentUserRole === "supervisory_admin";
  const canAssignAdmins = isSupervisoryAdmin || currentUserRole === "it_admin";
  const assignableRoles: UserRole[] = isSupervisoryAdmin
    ? ["driver", "fleet_officer", "department_head", "management_auditor", "it_admin", "supervisory_admin"]
    : canAssignAdmins
      ? ["driver", "fleet_officer", "department_head", "management_auditor", "it_admin"]
      : ["driver", "department_head", "management_auditor"];

  async function refreshUsers() {
    const res = await fetch("/api/v1/users", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users);
    }
    router.refresh();
  }

  function startEditUser(u: AdminUserItem) {
    setTableError(null);
    setNotice(null);
    setConfirmRemoveUser(null);
    if (editingUser?.id === u.id) {
      setEditingUser(null);
      return;
    }
    setEditingUser(u);
    setEditFullName(u.full_name || "");
    setEditPhone(u.phone_number || "");
    setEditStaffId(u.staff_id || "");
    setEditGender(u.gender || "");
    setEditDeptId(u.department_id || "");
    setEditStatus(u.account_status || "active");
    setEditLicNumber(u.license_number || "");
    setEditLicClass(u.license_class || "");
    setEditLicExpiry(u.license_expiry_date ? u.license_expiry_date.slice(0, 10) : "");
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setTableError(null);
    setNotice(null);
    setSavingEdit(true);

    try {
      const res = await fetch(`/api/v1/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: editFullName.trim(),
          phone_number: editPhone.trim() || null,
          staff_id: editStaffId.trim() || null,
          gender: editGender || null,
          department_id: editDeptId || null,
          account_status: editStatus,
          ...(editingUser.role === "driver"
            ? {
                license_number: editLicNumber.trim() || null,
                license_class: editLicClass.trim() || null,
                license_expiry_date: editLicExpiry || null,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTableError(data.error || "Could not update personal details.");
        return;
      }

      setNotice(`Updated personal details for ${editFullName.trim()}.`);
      setEditingUser(null);
      await refreshUsers();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreatedBanner(null);
    setSaving(true);

    try {
      const res = await fetch("/api/v1/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
          department_id: departmentId || null,
          phone_number: phoneNumber.trim() || null,
          staff_id: staffId.trim() || null,
          license_number: role === "driver" && licenseNumber.trim() ? licenseNumber.trim() : null,
          license_class: role === "driver" && licenseClass.trim() ? licenseClass.trim() : null,
          license_expiry_date: role === "driver" && licenseExpiryDate ? licenseExpiryDate : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create user account.");
        return;
      }

      setCreatedBanner({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        role,
      });
      setFullName("");
      setEmail("");
      setPassword("");
      setPhoneNumber("");
      setStaffId("");
      setLicenseNumber("");
      setLicenseClass("");
      setLicenseExpiryDate("");
      await refreshUsers();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleDisable(user: AdminUserItem) {
    setTableError(null);
    setNotice(null);
    const res = await fetch(`/api/v1/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_disabled: !user.is_disabled }),
    });
    if (!res.ok) {
      const data = await res.json();
      setTableError(data.error || "Could not update user status.");
      return;
    }
    setNotice(`${user.full_name} has been ${user.is_disabled ? "re-enabled" : "disabled"}.`);
    await refreshUsers();
  }

  async function handleRemoveUser(user: AdminUserItem) {
    setTableError(null);
    setNotice(null);
    setRemovingId(user.id);
    try {
      const res = await fetch(`/api/v1/users/${user.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setTableError(data.error || "Could not remove user account.");
        return;
      }
      setConfirmRemoveUser(null);
      if (editingUser?.id === user.id) setEditingUser(null);
      setNotice(`Deleted account for ${user.full_name}.`);
      await refreshUsers();
    } finally {
      setRemovingId(null);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resettingUser) return;
    setTableError(null);
    setNotice(null);
    setResetBanner(null);
    setSavingReset(true);
    try {
      const nextPassword = resetPasswordValue;
      const res = await fetch(`/api/v1/users/${resettingUser.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: nextPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTableError(data.error || "Could not reset user password.");
        return;
      }
      setResetBanner({
        fullName: resettingUser.full_name,
        email: resettingUser.email || "",
        password: nextPassword,
        provisionedNewLogin: Boolean(data.provisioned_new_login),
      });
      setResettingUser(null);
      setResetPasswordValue("");
      await refreshUsers();
    } finally {
      setSavingReset(false);
    }
  }

  const filteredUsers = users.filter((u) => {
    if (roleFilter === "admins" && !PROTECTED_ADMIN_ROLES.has(u.role)) return false;
    if (roleFilter === "drivers" && u.role !== "driver") return false;
    if (roleFilter === "oversight" && u.role !== "department_head" && u.role !== "management_auditor") return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [u.full_name, u.email, u.phone_number, u.staff_id, u.department_name, ROLE_LABELS[u.role]]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Assign new user account</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Public sign-up is disabled. Create login-ready UHAS accounts here for new drivers, department heads,
              auditors, fleet officers, or IT Admins.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPassword(generateStrongPassword())}
          >
            Generate password
          </button>
        </div>

        <form onSubmit={handleCreateUser}>
          {role === "driver" && departments.length === 0 && (
            <div className="alert-banner" style={{ marginBottom: 16 }}>
              <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
                <div>
                  <strong>Unit, department, or institute required first.</strong> Create at least one UHAS unit,
                  department, directorate, or institute before assigning a driver.
                </div>
                <Link className="btn" href="/admin/departments/new" style={{ whiteSpace: "nowrap" }}>
                  Create unit / department
                </Link>
              </div>
            </div>
          )}

          <div className="form-grid-3" style={{ marginBottom: 14 }}>
            <div className="field">
              <label htmlFor="u-name">Full Name</label>
              <input
                id="u-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-email">Email Address</label>
              <input
                id="u-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-pass">Temporary Password</label>
              <input
                id="u-pass"
                type="text"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-role">Assigned Role</label>
              <SelectMenu
                id="u-role"
                value={role}
                onChange={(val) => setRole(val as UserRole)}
                options={assignableRoles.map((r) => ({
                  value: r,
                  label: ROLE_LABELS[r],
                }))}
              />
            </div>
            <div className="field">
              <label htmlFor="u-dept">Department / Unit</label>
              <SelectMenu
                id="u-dept"
                required={role === "driver"}
                value={departmentId}
                onChange={setDepartmentId}
                options={[
                  {
                    value: "",
                    label:
                      role === "driver"
                        ? "Select department or unit"
                        : "Unassigned",
                  },
                  ...departments.map((d) => ({
                    value: d.id,
                    label: `${d.name} (${d.org_type})`,
                  })),
                ]}
              />
            </div>
            <div className="field">
              <label htmlFor="u-phone">Phone Number</label>
              <input
                id="u-phone"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-staff">Staff ID</label>
              <input
                id="u-staff"
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
              />
            </div>

            {role === "driver" && (
              <>
                <div className="field">
                  <label htmlFor="u-lic">License Number</label>
                  <input
                    id="u-lic"
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-lic-class">License Class</label>
                  <input
                    id="u-lic-class"
                    value={licenseClass}
                    onChange={(e) => setLicenseClass(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-lic-exp">License Expiry</label>
                  <DatePicker
                    id="u-lic-exp"
                    value={licenseExpiryDate}
                    onChange={setLicenseExpiryDate}
                    placeholder="Select expiry date"
                  />
                </div>
              </>
            )}
          </div>

          {error && <p className="error">{error}</p>}

          {createdBanner && (
            <div className="card status-banner-ok" style={{ padding: "14px 16px", marginTop: 8 }}>
              <strong style={{ display: "block", marginBottom: 4 }}>
                Account created for {createdBanner.fullName} ({ROLE_LABELS[createdBanner.role]})
              </strong>
              <div className="muted" style={{ fontSize: "0.86rem" }}>
                Email: <code>{createdBanner.email}</code> &middot; Temporary password:{" "}
                <code>{createdBanner.password}</code>
              </div>
              <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                Share these credentials securely with the user. They can sign in immediately at <code>/auth/sign-in</code>.
              </div>
            </div>
          )}

          <button
            className="btn"
            type="submit"
            disabled={saving || (role === "driver" && departments.length === 0)}
          >
            {saving ? "Creating account..." : "Assign account"}
          </button>
        </form>
      </div>

      {notice && (
        <div className="card status-banner-ok" style={{ padding: "12px 16px" }}>
          <strong style={{ color: "var(--uhas-forest-900)" }}>{notice}</strong>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>System User Accounts ({filteredUsers.length})</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
              Admins can edit, disable, or delete normal user accounts. Only a Supervisory Admin can edit, disable, or
              delete administrator accounts.
            </p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input
              type="search"
              className="search-input"
              placeholder="Search name, email, phone, staff ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {(
              [
                ["all", "All"],
                ["admins", "Admins & Officers"],
                ["drivers", "Drivers"],
                ["oversight", "Heads & Auditors"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`nav-pill ${roleFilter === key ? "nav-pill-active" : ""}`}
                onClick={() => setRoleFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {resetBanner && (
          <div className="card status-banner-ok" style={{ padding: "12px 16px", marginBottom: 14 }}>
            <strong style={{ display: "block", marginBottom: 4 }}>
              {resetBanner.provisionedNewLogin
                ? `Login credentials provisioned for ${resetBanner.fullName}`
                : `Temporary password reset for ${resetBanner.fullName}`}
            </strong>
            <div className="muted" style={{ fontSize: "0.84rem" }}>
              Email: <code>{resetBanner.email}</code> &middot; Temporary password:{" "}
              <code>{resetBanner.password}</code> &middot; Previous sessions revoked.
            </div>
          </div>
        )}

        {tableError && <p className="error">{tableError}</p>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Department</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUserId;
                const isProtectedAdmin = PROTECTED_ADMIN_ROLES.has(u.role);
                const canModifyTarget =
                  !isSelf &&
                  u.role !== "supervisory_admin" &&
                  (isSupervisoryAdmin || !isProtectedAdmin);
                const isEditingRow = editingUser?.id === u.id;
                const isResettingRow = resettingUser?.id === u.id;
                const isConfirmingRemove = confirmRemoveUser?.id === u.id;

                return (
                  <Fragment key={u.id}>
                    <tr style={isEditingRow ? { background: "var(--bg-surface-subtle)" } : undefined}>
                      <td>
                        <strong>{u.full_name}</strong>
                        <div className="muted" style={{ fontSize: "0.82rem" }}>
                          {u.email || "-"}
                          {u.phone_number ? ` · ${u.phone_number}` : ""}
                          {u.staff_id ? ` · ${u.staff_id}` : ""}
                        </div>
                      </td>
                      <td>
                        <span className={u.role === "supervisory_admin" ? "badge badge-warn" : "badge"}>
                          {ROLE_LABELS[u.role]}
                        </span>
                      </td>
                      <td>{u.department_name || <span className="muted">-</span>}</td>
                      <td>
                        <span className={u.is_disabled ? "badge badge-warn" : "badge"}>
                          {u.is_disabled ? "disabled" : u.account_status}
                        </span>
                      </td>
                      <td>
                        {isSelf ? (
                          <DropdownMenu
                            ariaLabel={`Actions for ${u.full_name}`}
                            options={[
                              {
                                label: "Edit my profile",
                                Icon: <UserCog size={15} />,
                                onClick: () => router.push("/profile"),
                              },
                            ]}
                          >
                            Actions
                          </DropdownMenu>
                        ) : canModifyTarget ? (
                          <DropdownMenu
                            ariaLabel={`Actions for ${u.full_name}`}
                            options={[
                              {
                                label: isEditingRow ? "Close editor" : "Edit details",
                                Icon: isEditingRow ? <X size={15} /> : <Pencil size={15} />,
                                onClick: () => {
                                  setResettingUser(null);
                                  startEditUser(u);
                                },
                              },
                              {
                                label: isResettingRow
                                  ? "Close password reset"
                                  : u.auth_user_id
                                    ? "Reset password"
                                    : "Provision login",
                                Icon: <KeyRound size={15} />,
                                onClick: () => {
                                  setEditingUser(null);
                                  setConfirmRemoveUser(null);
                                  setTableError(null);
                                  if (isResettingRow) {
                                    setResettingUser(null);
                                  } else {
                                    setResettingUser(u);
                                    setResetPasswordValue(generateStrongPassword());
                                  }
                                },
                              },
                              {
                                label: u.is_disabled ? "Re-enable account" : "Disable account",
                                Icon: u.is_disabled ? <Unlock size={15} /> : <Lock size={15} />,
                                tone: u.is_disabled ? "default" : "danger",
                                onClick: () => {
                                  void handleToggleDisable(u);
                                },
                              },
                              {
                                label: "Delete account",
                                Icon: <Trash2 size={15} />,
                                tone: "danger",
                                onClick: () => {
                                  setEditingUser(null);
                                  setTableError(null);
                                  setConfirmRemoveUser(u);
                                },
                              },
                            ]}
                          >
                            Actions
                          </DropdownMenu>
                        ) : (
                          <span className="badge badge-muted">
                            {u.role === "supervisory_admin" ? "Protected" : "Supervisory Admin only"}
                          </span>
                        )}
                      </td>
                    </tr>

                    {isEditingRow && (
                      <tr>
                        <td colSpan={5} style={{ background: "#f7faf8", padding: "18px 20px" }}>
                          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                            <div>
                              <strong style={{ fontSize: "0.96rem", color: "var(--uhas-forest-900)" }}>
                                Edit personal details: {u.full_name} ({ROLE_LABELS[u.role]})
                              </strong>
                              <div className="muted" style={{ fontSize: "0.82rem" }}>
                                Role is locked after creation. Update personal details, department, or status below.
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                              onClick={() => setEditingUser(null)}
                            >
                              Cancel
                            </button>
                          </div>

                          <form onSubmit={handleSaveEditUser}>
                            <div className="form-grid-3" style={{ marginBottom: 14 }}>
                              <div className="field">
                                <label htmlFor={`eu-name-${u.id}`}>Full Name</label>
                                <input
                                  id={`eu-name-${u.id}`}
                                  required
                                  value={editFullName}
                                  onChange={(e) => setEditFullName(e.target.value)}
                                />
                              </div>
                              <div className="field">
                                <label htmlFor={`eu-phone-${u.id}`}>Phone Number</label>
                                <input
                                  id={`eu-phone-${u.id}`}
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                />
                              </div>
                              <div className="field">
                                <label htmlFor={`eu-staff-${u.id}`}>Staff ID</label>
                                <input
                                  id={`eu-staff-${u.id}`}
                                  value={editStaffId}
                                  onChange={(e) => setEditStaffId(e.target.value)}
                                />
                              </div>
                              <div className="field">
                                <label htmlFor={`eu-gender-${u.id}`}>Gender</label>
                                <SelectMenu
                                  id={`eu-gender-${u.id}`}
                                  value={editGender}
                                  onChange={setEditGender}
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
                                <label htmlFor={`eu-dept-${u.id}`}>Department / Unit</label>
                                <SelectMenu
                                  id={`eu-dept-${u.id}`}
                                  required={u.role === "driver"}
                                  value={editDeptId}
                                  onChange={setEditDeptId}
                                  options={[
                                    {
                                      value: "",
                                      label:
                                        u.role === "driver"
                                          ? "Select a unit, department, or institute"
                                          : "Unassigned",
                                    },
                                    ...departments.map((d) => ({
                                      value: d.id,
                                      label: `${d.name} (${d.org_type})`,
                                    })),
                                  ]}
                                />
                              </div>
                              <div className="field">
                                <label htmlFor={`eu-status-${u.id}`}>Account Status</label>
                                <SelectMenu
                                  id={`eu-status-${u.id}`}
                                  value={editStatus}
                                  onChange={setEditStatus}
                                  options={[
                                    { value: "active", label: "Active" },
                                    { value: "on_leave", label: "On Leave" },
                                    { value: "suspended", label: "Suspended" },
                                  ]}
                                />
                              </div>

                              {u.role === "driver" && (
                                <>
                                  <div className="field">
                                    <label htmlFor={`eu-lic-${u.id}`}>License Number</label>
                                    <input
                                      id={`eu-lic-${u.id}`}
                                      value={editLicNumber}
                                      onChange={(e) => setEditLicNumber(e.target.value)}
                                    />
                                  </div>
                                  <div className="field">
                                    <label htmlFor={`eu-lic-class-${u.id}`}>License Class</label>
                                    <input
                                      id={`eu-lic-class-${u.id}`}
                                      value={editLicClass}
                                      onChange={(e) => setEditLicClass(e.target.value)}
                                    />
                                  </div>
                                  <div className="field">
                                    <label htmlFor={`eu-lic-exp-${u.id}`}>License Expiry</label>
                                    <DatePicker
                                      id={`eu-lic-exp-${u.id}`}
                                      value={editLicExpiry}
                                      onChange={setEditLicExpiry}
                                      placeholder="Select expiry date"
                                    />
                                  </div>
                                </>
                              )}
                            </div>

                            <div className="row" style={{ gap: 10 }}>
                              <button className="btn" type="submit" disabled={savingEdit}>
                                {savingEdit ? "Saving..." : "Save personal details"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setEditingUser(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}

                    {isResettingRow && (
                      <tr>
                        <td colSpan={5} style={{ background: "#f7faf8", padding: "16px 20px" }}>
                          <form onSubmit={handleResetPassword}>
                            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                              <div style={{ flex: "1 1 280px" }}>
                                <strong style={{ display: "block", marginBottom: 4, color: "var(--uhas-forest-900)" }}>
                                  {u.auth_user_id ? "Reset temporary password" : "Provision sign-in credentials"}:{" "}
                                  {u.full_name}
                                </strong>
                                <div className="muted" style={{ fontSize: "0.82rem" }}>
                                  Sets a new temporary password for <code>{u.email || "missing email"}</code> and signs
                                  out any active sessions.
                                </div>
                              </div>
                              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                                <input
                                  type="text"
                                  required
                                  minLength={8}
                                  value={resetPasswordValue}
                                  onChange={(e) => setResetPasswordValue(e.target.value)}
                                  style={{
                                    minHeight: 40,
                                    padding: "8px 12px",
                                    borderRadius: 10,
                                    border: "1px solid var(--border-strong)",
                                    fontFamily: "var(--font-mono)",
                                    fontSize: "0.86rem",
                                    minWidth: 200,
                                  }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => setResetPasswordValue(generateStrongPassword())}
                                >
                                  Generate
                                </button>
                                <button type="submit" className="btn" disabled={savingReset}>
                                  {savingReset ? "Saving..." : "Set password"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => setResettingUser(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}

                    {isConfirmingRemove && (
                      <tr>
                        <td colSpan={5} style={{ background: "#fef2f2", padding: "14px 18px" }}>
                          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                            <div style={{ fontSize: "0.86rem", color: "#991b1b" }}>
                              <strong>Delete {u.full_name} ({ROLE_LABELS[u.role]})?</strong> This deletes their login
                              credentials permanently, unassigns any vehicle, and frees their email and staff ID.
                            </div>
                            <div className="row" style={{ gap: 8 }}>
                              <button
                                type="button"
                                className="btn btn-danger"
                                disabled={removingId === u.id}
                                onClick={() => handleRemoveUser(u)}
                              >
                                {removingId === u.id ? "Deleting..." : "Confirm delete"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={removingId === u.id}
                                onClick={() => setConfirmRemoveUser(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
