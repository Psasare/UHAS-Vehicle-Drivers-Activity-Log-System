"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, X } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";
import { DatePicker } from "@/components/ui/date-picker";

export interface DriverItem {
  id: string;
  staff_id: string | null;
  phone_number: string | null;
  email: string | null;
  full_name: string;
  gender: string | null;
  department_id: string | null;
  department_name: string | null;
  account_status: string;
  license_number: string | null;
  license_class: string | null;
  license_expiry_date: string | null;
  assigned_vehicle_reg: string | null;
}

export function DriversManager({
  initialDrivers,
  departments,
  canManage,
}: {
  initialDrivers: DriverItem[];
  departments: { id: string; name: string }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [drivers, setDrivers] = useState(initialDrivers);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Create form state
  const [fullName, setFullName] = useState("");
  const [staffId, setStaffId] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [gender, setGender] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [licenseClass, setLicenseClass] = useState("C");
  const [licenseExpiry, setLicenseExpiry] = useState("");

  // Edit driver personal details state
  const [editingDriver, setEditingDriver] = useState<DriverItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editStaffId, setEditStaffId] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editGender, setEditGender] = useState("");
  const [editDeptId, setEditDeptId] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [editLicNumber, setEditLicNumber] = useState("");
  const [editLicClass, setEditLicClass] = useState("");
  const [editLicExpiry, setEditLicExpiry] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteDriver, setConfirmDeleteDriver] = useState<DriverItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function refreshDrivers() {
    const res = await fetch("/api/v1/drivers");
    if (res.ok) {
      const data = await res.json();
      setDrivers(data.drivers);
    }
    router.refresh();
  }

  function startEditDriver(d: DriverItem) {
    setError(null);
    setNotice(null);
    if (editingDriver?.id === d.id) {
      setEditingDriver(null);
      return;
    }
    setEditingDriver(d);
    setEditName(d.full_name || "");
    setEditStaffId(d.staff_id || "");
    setEditPhone(d.phone_number || "");
    setEditEmail(d.email || "");
    setEditGender(d.gender || "");
    setEditDeptId(d.department_id || "");
    setEditStatus(d.account_status || "active");
    setEditLicNumber(d.license_number || "");
    setEditLicClass(d.license_class || "");
    setEditLicExpiry(d.license_expiry_date ? d.license_expiry_date.slice(0, 10) : "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDriver) return;
    setError(null);
    setNotice(null);
    setSavingEdit(true);

    try {
      const res = await fetch(`/api/v1/drivers/${editingDriver.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: editName.trim(),
          staff_id: editStaffId.trim() || null,
          phone_number: editPhone.trim() || null,
          email: editEmail.trim().toLowerCase() || null,
          gender: editGender || null,
          department_id: editDeptId || null,
          account_status: editStatus,
          license_number: editLicNumber.trim() || null,
          license_class: editLicClass.trim() || null,
          license_expiry_date: editLicExpiry || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not update driver details.");
        return;
      }
      setNotice(`Updated personal details for ${editName.trim()}.`);
      setEditingDriver(null);
      await refreshDrivers();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/v1/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          staff_id: staffId || null,
          phone_number: phoneNumber,
          email: email || null,
          gender: gender || null,
          department_id: departmentId || null,
          license_number: licenseNumber,
          license_class: licenseClass,
          license_expiry_date: licenseExpiry,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create driver.");
        return;
      }
      setFullName("");
      setStaffId("");
      setPhoneNumber("");
      setEmail("");
      setGender("");
      setLicenseNumber("");
      setLicenseExpiry("");
      setNotice("Driver profile saved.");
      await refreshDrivers();
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(id: string, name: string) {
    setError(null);
    setNotice(null);
    setDeletingId(id);
    try {
      const res = await fetch(`/api/v1/drivers/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Could not delete ${name}.`);
        return;
      }
      if (editingDriver?.id === id) setEditingDriver(null);
      setConfirmDeleteDriver(null);
      setNotice(`Deleted driver account for ${name}.`);
      await refreshDrivers();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      {canManage && (
        <details className="disclosure">
          <summary>
            <span>Register new driver</span>
            <span className="badge">Add</span>
          </summary>
          <div className="disclosure-body">
            {departments.length === 0 && (
              <div className="alert-banner" style={{ marginBottom: 16 }}>
                <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <strong>Unit, department, or institute required first.</strong> Create at least one UHAS unit,
                    department, directorate, or institute before registering a driver.
                  </div>
                  <Link className="btn" href="/admin/departments/new" style={{ whiteSpace: "nowrap" }}>
                    Create unit / department
                  </Link>
                </div>
              </div>
            )}
            <form onSubmit={handleCreate}>
              <div className="form-section">
                <h3 className="form-section-title">Personal &amp; contact details</h3>
                <div className="form-grid-3">
                  <div className="field">
                    <label htmlFor="d-name">
                      <span>Full Name</span>
                      <span className="field-meta field-meta-required">Required</span>
                    </label>
                    <input id="d-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="d-phone">
                      <span>Phone Number</span>
                      <span className="field-meta field-meta-required">Required</span>
                    </label>
                    <input
                      id="d-phone"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="d-email">
                      <span>Email Address</span>
                      <span className="field-meta">Optional</span>
                    </label>
                    <input id="d-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="d-staff">
                      <span>Staff ID</span>
                      <span className="field-meta">Optional</span>
                    </label>
                    <input id="d-staff" value={staffId} onChange={(e) => setStaffId(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="d-gender">
                      <span>Gender</span>
                      <span className="field-meta">Optional</span>
                    </label>
                    <SelectMenu
                      id="d-gender"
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
                    <label htmlFor="d-dept">
                      <span>Department / Unit</span>
                      <span className="field-meta field-meta-required">Required</span>
                    </label>
                    <SelectMenu
                      id="d-dept"
                      required
                      value={departmentId}
                      onChange={setDepartmentId}
                      options={[
                        { value: "", label: "Select a unit, department, or institute" },
                        ...departments.map((d) => ({ value: d.id, label: d.name })),
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div className="form-section">
                <h3 className="form-section-title">Driver license details</h3>
                <div className="form-grid-3">
                  <div className="field">
                    <label htmlFor="d-lic">
                      <span>License Number</span>
                      <span className="field-meta field-meta-required">Required</span>
                    </label>
                    <input
                      id="d-lic"
                      required
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="d-class">
                      <span>License Class</span>
                      <span className="field-meta field-meta-required">Required</span>
                    </label>
                    <input id="d-class" required value={licenseClass} onChange={(e) => setLicenseClass(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="d-exp">
                      <span>License Expiry</span>
                      <span className="field-meta field-meta-required">Required</span>
                    </label>
                    <DatePicker
                      id="d-exp"
                      required
                      value={licenseExpiry}
                      onChange={setLicenseExpiry}
                      placeholder="Select expiry date"
                    />
                  </div>
                </div>
              </div>
              {error && !editingDriver && <p className="error" style={{ marginTop: 12 }}>{error}</p>}
              <div style={{ marginTop: 18 }}>
                <button className="btn" type="submit" disabled={saving || departments.length === 0}>
                  {saving ? "Saving..." : "Save driver"}
                </button>
              </div>
            </form>
          </div>
        </details>
      )}

      {notice && (
        <div className="card status-banner-ok" style={{ padding: "12px 16px" }}>
          <strong style={{ color: "var(--uhas-forest-900)" }}>{notice}</strong>
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Drivers ({drivers.length})</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Driver</th>
                <th>Contact</th>
                <th>Department</th>
                <th>License</th>
                <th>Vehicle</th>
                <th>Status</th>
                {canManage && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {drivers.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="muted">
                    No drivers registered yet.
                  </td>
                </tr>
              ) : (
                drivers.map((d) => {
                  const isEditingRow = editingDriver?.id === d.id;
                  return (
                    <Fragment key={d.id}>
                      <tr style={isEditingRow ? { background: "var(--bg-surface-subtle)" } : undefined}>
                        <td>
                          <strong>{d.full_name}</strong>
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {d.staff_id || "No staff ID"}
                            {d.gender ? ` · ${d.gender.replaceAll("_", " ")}` : ""}
                          </div>
                        </td>
                        <td>
                          {d.phone_number || <span className="muted">No phone</span>}
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {d.email || "-"}
                          </div>
                        </td>
                        <td>{d.department_name || <span className="muted">-</span>}</td>
                        <td>
                          {d.license_number ? (
                            <>
                              {d.license_number} ({d.license_class})
                              <div className="muted" style={{ fontSize: "0.78rem" }}>
                                Exp: {d.license_expiry_date}
                              </div>
                            </>
                          ) : (
                            <span className="muted">Profile incomplete</span>
                          )}
                        </td>
                        <td>{d.assigned_vehicle_reg || <span className="muted">Unassigned</span>}</td>
                        <td>
                          <span className={d.account_status === "active" ? "badge" : "badge badge-warn"}>
                            {d.account_status}
                          </span>
                        </td>
                        {canManage && (
                          <td>
                            <DropdownMenu
                              ariaLabel={`Actions for ${d.full_name}`}
                              options={[
                                {
                                  label: isEditingRow ? "Close editor" : "Edit driver",
                                  Icon: isEditingRow ? <X size={15} /> : <Pencil size={15} />,
                                  onClick: () => startEditDriver(d),
                                },
                                {
                                  label: "Delete driver",
                                  Icon: <Trash2 size={15} />,
                                  tone: "danger",
                                  onClick: () => {
                                    setEditingDriver(null);
                                    setError(null);
                                    setConfirmDeleteDriver(d);
                                  },
                                },
                              ]}
                            >
                              Actions
                            </DropdownMenu>
                          </td>
                        )}
                      </tr>
                      {canManage && isEditingRow && (
                        <tr>
                          <td colSpan={7} style={{ background: "#f7faf8", padding: "18px 20px" }}>
                            <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                              <div>
                                <strong style={{ fontSize: "0.96rem", color: "var(--uhas-forest-900)" }}>
                                  Edit driver details: {d.full_name}
                                </strong>
                                <div className="muted" style={{ fontSize: "0.82rem" }}>
                                  Update contact details, staff ID, gender, department assignment, status, and license.
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                                onClick={() => setEditingDriver(null)}
                              >
                                Cancel
                              </button>
                            </div>
                            <form onSubmit={handleSaveEdit}>
                              <div className="form-grid-3" style={{ marginBottom: 14 }}>
                                <div className="field">
                                  <label htmlFor={`ed-name-${d.id}`}>Full Name</label>
                                  <input
                                    id={`ed-name-${d.id}`}
                                    required
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-staff-${d.id}`}>Staff ID</label>
                                  <input
                                    id={`ed-staff-${d.id}`}
                                    value={editStaffId}
                                    onChange={(e) => setEditStaffId(e.target.value)}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-phone-${d.id}`}>Phone Number</label>
                                  <input
                                    id={`ed-phone-${d.id}`}
                                    value={editPhone}
                                    onChange={(e) => setEditPhone(e.target.value)}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-email-${d.id}`}>Email Address</label>
                                  <input
                                    id={`ed-email-${d.id}`}
                                    type="email"
                                    value={editEmail}
                                    onChange={(e) => setEditEmail(e.target.value)}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-gender-${d.id}`}>Gender</label>
                                  <SelectMenu
                                    id={`ed-gender-${d.id}`}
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
                                  <label htmlFor={`ed-dept-${d.id}`}>
                                    <span>Department / Unit</span>
                                    <span className="field-meta field-meta-required">Required</span>
                                  </label>
                                  <SelectMenu
                                    id={`ed-dept-${d.id}`}
                                    required
                                    value={editDeptId}
                                    onChange={setEditDeptId}
                                    options={[
                                      { value: "", label: "Select a unit, department, or institute" },
                                      ...departments.map((dept) => ({ value: dept.id, label: dept.name })),
                                    ]}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-status-${d.id}`}>Account Status</label>
                                  <SelectMenu
                                    id={`ed-status-${d.id}`}
                                    value={editStatus}
                                    onChange={setEditStatus}
                                    options={[
                                      { value: "active", label: "Active" },
                                      { value: "on_leave", label: "On Leave" },
                                      { value: "suspended", label: "Suspended" },
                                    ]}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-lic-${d.id}`}>License Number</label>
                                  <input
                                    id={`ed-lic-${d.id}`}
                                    value={editLicNumber}
                                    onChange={(e) => setEditLicNumber(e.target.value)}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-class-${d.id}`}>License Class</label>
                                  <input
                                    id={`ed-class-${d.id}`}
                                    value={editLicClass}
                                    onChange={(e) => setEditLicClass(e.target.value)}
                                  />
                                </div>
                                <div className="field">
                                  <label htmlFor={`ed-exp-${d.id}`}>License Expiry</label>
                                  <DatePicker
                                    id={`ed-exp-${d.id}`}
                                    value={editLicExpiry}
                                    onChange={setEditLicExpiry}
                                    placeholder="Select expiry date"
                                  />
                                </div>
                              </div>
                              {error && <p className="error">{error}</p>}
                              <div className="row" style={{ gap: 10 }}>
                                <button className="btn" type="submit" disabled={savingEdit}>
                                  {savingEdit ? "Saving..." : "Save driver details"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => setEditingDriver(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                      {canManage && confirmDeleteDriver?.id === d.id && (
                        <tr>
                          <td colSpan={7} style={{ background: "#fef2f2", padding: "14px 18px" }}>
                            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                              <div style={{ fontSize: "0.86rem", color: "#991b1b" }}>
                                <strong>Delete driver {d.full_name}?</strong> This removes their login credentials,
                                unassigns any vehicle, and frees their email, phone, and license number.
                              </div>
                              <div className="row" style={{ gap: 8 }}>
                                <button
                                  type="button"
                                  className="btn btn-danger"
                                  disabled={deletingId === d.id}
                                  onClick={() => handleArchive(d.id, d.full_name)}
                                >
                                  {deletingId === d.id ? "Deleting..." : "Confirm delete"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={deletingId === d.id}
                                  onClick={() => setConfirmDeleteDriver(null)}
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
