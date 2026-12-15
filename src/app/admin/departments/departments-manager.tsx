"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Pencil, X } from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { SelectMenu } from "@/components/ui/select-menu";

export interface DepartmentItem {
  id: string;
  name: string;
  org_type: string;
  code: string | null;
  drivers_count?: number;
  users_count?: number;
  vehicles_count?: number;
}

const TYPE_LABELS: Record<string, string> = {
  department: "Department",
  unit: "Unit",
  directorate: "Directorate",
  institute: "Institute",
};

export function DepartmentsManager({
  initialDepartments,
  canManage,
}: {
  initialDepartments: DepartmentItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [departments, setDepartments] = useState(initialDepartments);
  const [filter, setFilter] = useState<"all" | "department" | "unit" | "directorate" | "institute">("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editOrgType, setEditOrgType] = useState("department");
  const [editCode, setEditCode] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  async function refreshDepartments() {
    const res = await fetch("/api/v1/departments");
    if (res.ok) {
      const data = await res.json();
      setDepartments(data.departments);
    }
    router.refresh();
  }

  function startEdit(dept: DepartmentItem) {
    setError(null);
    setNotice(null);
    setEditingId(dept.id);
    setEditName(dept.name);
    setEditOrgType(dept.org_type);
    setEditCode(dept.code || "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setError(null);
    setNotice(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/v1/departments/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          org_type: editOrgType,
          code: editCode.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not update entry.");
        return;
      }
      setEditingId(null);
      setNotice("Unit details updated.");
      await refreshDepartments();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleArchive(id: string, name: string) {
    setError(null);
    setNotice(null);
    setArchivingId(id);
    try {
      const res = await fetch(`/api/v1/departments/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Could not archive entry.");
        return;
      }
      if (editingId === id) setEditingId(null);
      setConfirmArchiveId(null);
      setNotice(`Archived "${name}".`);
      await refreshDepartments();
    } finally {
      setArchivingId(null);
    }
  }

  const visible = departments.filter((d) => {
    if (filter !== "all" && d.org_type !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [d.name, d.org_type, d.code].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: "0 0 4px" }}>
            Departments, Units, Directorates &amp; Institutes ({visible.length})
          </h2>
          <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
            Drivers must be assigned to one of these active UHAS organizational units.
          </p>
        </div>
        {canManage && (
          <Link className="btn" href="/admin/departments/new">
            + Create departments / units
          </Link>
        )}
      </div>

      <div className="filter-bar">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {(
            [
              ["all", `All (${departments.length})`],
              ["department", `Departments (${departments.filter((d) => d.org_type === "department").length})`],
              ["unit", `Units (${departments.filter((d) => d.org_type === "unit").length})`],
              ["directorate", `Directorates (${departments.filter((d) => d.org_type === "directorate").length})`],
              ["institute", `Institutes (${departments.filter((d) => d.org_type === "institute").length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`nav-pill ${filter === key ? "nav-pill-active" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="search-input"
          placeholder="Search name or code..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p style={{ color: "var(--uhas-emerald-600)", fontWeight: 600 }}>{notice}</p>}

      {visible.length === 0 ? (
        <div style={{ padding: "12px 0" }}>
          <p className="muted" style={{ marginTop: 0 }}>
            No entries found in this category yet.
          </p>
          {canManage && (
            <Link className="btn btn-secondary" href="/admin/departments/new">
              Create departments, units, directorates, or institutes
            </Link>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Code</th>
                <th>Assigned</th>
                {canManage && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((d) => (
                <Fragment key={d.id}>
                  <tr>
                    <td>
                      <strong>{d.name}</strong>
                    </td>
                    <td>
                      <span className="badge">{TYPE_LABELS[d.org_type] || d.org_type}</span>
                    </td>
                    <td>{d.code ? <code>{d.code}</code> : <span className="muted">None</span>}</td>
                    <td className="num" style={{ fontSize: "0.82rem" }}>
                      {d.drivers_count ?? 0} driver{(d.drivers_count ?? 0) === 1 ? "" : "s"} &middot;{" "}
                      {d.vehicles_count ?? 0} vehicle{(d.vehicles_count ?? 0) === 1 ? "" : "s"}
                      {(d.users_count ?? 0) > (d.drivers_count ?? 0) && (
                        <div className="muted" style={{ fontSize: "0.75rem" }}>
                          {d.users_count} total staff
                        </div>
                      )}
                    </td>
                    {canManage && (
                      <td>
                        <DropdownMenu
                          ariaLabel={`Actions for ${d.name}`}
                          options={[
                            {
                              label: editingId === d.id ? "Close editor" : "Edit unit",
                              Icon: editingId === d.id ? <X size={15} /> : <Pencil size={15} />,
                              onClick: () => {
                                setConfirmArchiveId(null);
                                if (editingId === d.id) setEditingId(null);
                                else startEdit(d);
                              },
                            },
                            {
                              label: "Archive unit",
                              Icon: <Archive size={15} />,
                              tone: "danger",
                              onClick: () => {
                                setEditingId(null);
                                setError(null);
                                setConfirmArchiveId(d.id);
                              },
                            },
                          ]}
                        >
                          Actions
                        </DropdownMenu>
                      </td>
                    )}
                  </tr>
                  {editingId === d.id && (
                    <tr>
                      <td colSpan={canManage ? 5 : 4} style={{ background: "#f7faf8", padding: "14px 16px" }}>
                        <form onSubmit={handleSaveEdit}>
                          <div className="form-grid" style={{ marginBottom: 10 }}>
                            <div className="field" style={{ marginBottom: 0 }}>
                              <label htmlFor={`dept-name-${d.id}`}>Name</label>
                              <input
                                id={`dept-name-${d.id}`}
                                required
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                              />
                            </div>
                            <div className="field" style={{ marginBottom: 0 }}>
                              <label htmlFor={`dept-type-${d.id}`}>Category</label>
                              <SelectMenu
                                id={`dept-type-${d.id}`}
                                value={editOrgType}
                                onChange={setEditOrgType}
                                options={[
                                  { value: "department", label: "Department" },
                                  { value: "unit", label: "Unit" },
                                  { value: "directorate", label: "Directorate" },
                                  { value: "institute", label: "Institute" },
                                ]}
                              />
                            </div>
                            <div className="field" style={{ marginBottom: 0 }}>
                              <label htmlFor={`dept-code-${d.id}`}>Short Code</label>
                              <input
                                id={`dept-code-${d.id}`}
                                value={editCode}
                                onChange={(e) => setEditCode(e.target.value)}
                              />
                            </div>
                          </div>
                          <div className="row" style={{ gap: 8 }}>
                            <button className="btn" type="submit" disabled={savingEdit}>
                              {savingEdit ? "Saving..." : "Save changes"}
                            </button>
                            <button
                              className="btn btn-secondary"
                              type="button"
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  )}
                  {canManage && confirmArchiveId === d.id && (
                    <tr>
                      <td colSpan={5} style={{ background: "#fef2f2", padding: "14px 18px" }}>
                        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                          <div style={{ fontSize: "0.86rem", color: "#991b1b" }}>
                            <strong>Archive &ldquo;{d.name}&rdquo;?</strong> Archived units are hidden from driver and
                            vehicle assignment lists. Units with active staff or vehicles must be reassigned first.
                          </div>
                          <div className="row" style={{ gap: 8 }}>
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={archivingId === d.id}
                              onClick={() => void handleArchive(d.id, d.name)}
                            >
                              {archivingId === d.id ? "Archiving..." : "Confirm archive"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={archivingId === d.id}
                              onClick={() => setConfirmArchiveId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
