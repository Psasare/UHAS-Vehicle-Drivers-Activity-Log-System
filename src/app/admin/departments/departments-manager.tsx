"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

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

  async function refreshDepartments() {
    const res = await fetch("/api/v1/departments");
    if (res.ok) {
      const data = await res.json();
      setDepartments(data.departments);
    }
    router.refresh();
  }

  async function handleArchive(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/departments/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Could not archive entry.");
      return;
    }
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
                <tr key={d.id}>
                  <td>
                    <strong>{d.name}</strong>
                  </td>
                  <td>
                    <span className="badge">{TYPE_LABELS[d.org_type] || d.org_type}</span>
                  </td>
                  <td>{d.code ? <code>{d.code}</code> : <span className="muted">-</span>}</td>
                  {canManage && (
                    <td>
                      <button className="btn btn-danger" type="button" onClick={() => handleArchive(d.id)}>
                        Archive
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
