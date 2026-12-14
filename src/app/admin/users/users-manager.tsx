"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { UserRole } from "@/lib/auth/rbac";
import { ROLE_LABELS } from "@/lib/auth/roles";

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

  // Edit user/driver personal details state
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

  const isSystemAdmin = currentUserRole === "it_admin";
  const assignableRoles: UserRole[] = isSystemAdmin
    ? ["driver", "fleet_officer", "department_head", "management_auditor", "it_admin"]
    : ["driver", "department_head", "management_auditor"];

  async function refreshUsers() {
    const res = await fetch("/api/v1/users");
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users);
    }
    router.refresh();
  }

  function startEditUser(u: AdminUserItem) {
    setError(null);
    setNotice(null);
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
    setError(null);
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
        setError(data.error || "Could not update personal details.");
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
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/v1/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_disabled: !user.is_disabled }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Could not update user status.");
      return;
    }
    await refreshUsers();
  }

  async function handleRoleChange(user: AdminUserItem, nextRole: UserRole) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/v1/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: nextRole }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Could not update user role.");
      return;
    }
    await refreshUsers();
  }

  const filteredUsers = users.filter((u) => {
    if (roleFilter === "admins") return u.role === "it_admin" || u.role === "fleet_officer";
    if (roleFilter === "drivers") return u.role === "driver";
    if (roleFilter === "oversight") return u.role === "department_head" || u.role === "management_auditor";
    return true;
  });

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {editingUser && (
        <div className="card" style={{ borderColor: "var(--accent-primary)" }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: "0 0 4px" }}>
                Edit personal details: {editingUser.full_name} ({ROLE_LABELS[editingUser.role]})
              </h2>
              <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
                Update name, contact details, staff ID, gender, department, and status.
              </p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>
              Cancel
            </button>
          </div>

          <form onSubmit={handleSaveEditUser}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="eu-name">Full Name</label>
                <input
                  id="eu-name"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="eu-phone">Phone Number</label>
                <input id="eu-phone" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="eu-staff">Staff ID</label>
                <input id="eu-staff" value={editStaffId} onChange={(e) => setEditStaffId(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="eu-gender">Gender</label>
                <select id="eu-gender" value={editGender} onChange={(e) => setEditGender(e.target.value)}>
                  <option value="">Not specified</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="eu-dept">
                  Unit / Department / Institute {editingUser.role === "driver" ? "(required)" : ""}
                </label>
                <select
                  id="eu-dept"
                  required={editingUser.role === "driver"}
                  value={editDeptId}
                  onChange={(e) => setEditDeptId(e.target.value)}
                >
                  <option value="">
                    {editingUser.role === "driver" ? "Select a unit, department, or institute..." : "Unassigned"}
                  </option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.org_type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="eu-status">Account Status</label>
                <select id="eu-status" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>

              {editingUser.role === "driver" && (
                <>
                  <div className="field">
                    <label htmlFor="eu-lic">License Number</label>
                    <input id="eu-lic" value={editLicNumber} onChange={(e) => setEditLicNumber(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="eu-lic-class">License Class</label>
                    <input id="eu-lic-class" value={editLicClass} onChange={(e) => setEditLicClass(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="eu-lic-exp">License Expiry</label>
                    <input
                      id="eu-lic-exp"
                      type="date"
                      value={editLicExpiry}
                      onChange={(e) => setEditLicExpiry(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            {error && <p className="error">{error}</p>}

            <div className="row" style={{ gap: 10 }}>
              <button className="btn" type="submit" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save personal details"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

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
                <Link className="btn" href="/admin/departments" style={{ whiteSpace: "nowrap" }}>
                  Create unit / department
                </Link>
              </div>
            </div>
          )}

          <div className="form-grid">
            <div className="field">
              <label htmlFor="u-name">Full Name</label>
              <input
                id="u-name"
                required
                placeholder="e.g. Kwame Mensah"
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
                placeholder="name@uhas.edu.gh"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-pass">Temporary Password (min 8 chars)</label>
              <input
                id="u-pass"
                type="text"
                required
                minLength={8}
                placeholder="Enter or generate password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-role">Assigned Role</label>
              <select id="u-role" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="u-dept">
                Unit / Department / Institute {role === "driver" ? "(required for drivers)" : "(optional)"}
              </label>
              <select
                id="u-dept"
                required={role === "driver"}
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">
                  {role === "driver" ? "Select a unit, department, or institute..." : "Unassigned"}
                </option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.org_type})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="u-phone">Phone Number (optional)</label>
              <input
                id="u-phone"
                placeholder="0240000000"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-staff">Staff ID (optional)</label>
              <input
                id="u-staff"
                placeholder="UHAS-STF-001"
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
              />
            </div>

            {role === "driver" && (
              <>
                <div className="field">
                  <label htmlFor="u-lic">License Number (optional)</label>
                  <input
                    id="u-lic"
                    placeholder="GHA-DL-123456"
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-lic-class">License Class (optional)</label>
                  <input
                    id="u-lic-class"
                    placeholder="C / D"
                    value={licenseClass}
                    onChange={(e) => setLicenseClass(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-lic-exp">License Expiry (optional)</label>
                  <input
                    id="u-lic-exp"
                    type="date"
                    value={licenseExpiryDate}
                    onChange={(e) => setLicenseExpiryDate(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>

          {error && !editingUser && <p className="error">{error}</p>}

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
          <h2 style={{ margin: 0 }}>System User Accounts ({filteredUsers.length})</h2>
          <div className="row" style={{ gap: 6 }}>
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
                const canModifyTarget =
                  !isSelf && (isSystemAdmin || (u.role !== "it_admin" && u.role !== "fleet_officer"));
                return (
                  <tr
                    key={u.id}
                    style={editingUser?.id === u.id ? { background: "var(--bg-surface-subtle)" } : undefined}
                  >
                    <td>
                      <strong>{u.full_name}</strong>
                      <div className="muted" style={{ fontSize: "0.82rem" }}>
                        {u.email || "-"}
                        {u.phone_number ? ` · ${u.phone_number}` : ""}
                        {u.staff_id ? ` · ${u.staff_id}` : ""}
                      </div>
                    </td>
                    <td>
                      {canModifyTarget ? (
                        <select
                          aria-label={`Role for ${u.full_name}`}
                          value={u.role}
                          style={{ padding: "5px 8px", fontSize: "0.82rem", width: "auto" }}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        >
                          {assignableRoles.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="badge">{ROLE_LABELS[u.role]}</span>
                      )}
                    </td>
                    <td>{u.department_name || <span className="muted">-</span>}</td>
                    <td>
                      <span className={u.is_disabled ? "badge badge-warn" : "badge"}>
                        {u.is_disabled ? "disabled" : u.account_status}
                      </span>
                    </td>
                    <td>
                      {isSelf ? (
                        <Link
                          href="/profile"
                          className="btn btn-secondary"
                          style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                        >
                          Edit my profile
                        </Link>
                      ) : canModifyTarget ? (
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                            onClick={() => startEditUser(u)}
                          >
                            Edit details
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                            onClick={() => handleToggleDisable(u)}
                          >
                            {u.is_disabled ? "Enable" : "Disable"}
                          </button>
                        </div>
                      ) : (
                        <span className="muted" style={{ fontSize: "0.8rem" }}>
                          IT Admin only
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
