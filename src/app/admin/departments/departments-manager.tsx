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
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editOrgType, setEditOrgType] = useState("department");
  const [editCode, setEditCode] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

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

  async function handleArchive(id: string) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/v1/departments/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Could not archive entry.");
      return;
    }
    if (editingId === id) setEditingId(null);
    await refreshDepartments();
  }

  const visible = filter === "all" ? departments : departments.filter((d) => d.org_type === filter);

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

      <div className="row" style={{ gap: 6, marginBottom: 14 }}>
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
                    {canManage && (
                      <td>
                        <DropdownMenu
                          ariaLabel={`Actions for ${d.name}`}
                          options={[
                            {
                              label: editingId === d.id ? "Close editor" : "Edit unit",
                              Icon: editingId === d.id ? <X size={15} /> : <Pencil size={15} />,
                              onClick: () => (editingId === d.id ? setEditingId(null) : startEdit(d)),
                            },
                            {
                              label: "Archive unit",
                              Icon: <Archive size={15} />,
                              tone: "danger",
                              onClick: () => {
                                void handleArchive(d.id);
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
                      <td colSpan={4} style={{ background: "#f7faf8", padding: "14px 16px" }}>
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
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
