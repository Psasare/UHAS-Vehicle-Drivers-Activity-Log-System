"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type OrgType = "department" | "unit" | "directorate" | "institute";

interface StagedOrgItem {
  tempId: string;
  org_type: OrgType;
  name: string;
  code: string;
}

const TYPE_META: Record<
  OrgType,
  { label: string; plural: string; nameLabel: string; placeholder: string; codePlaceholder: string }
> = {
  department: {
    label: "Department",
    plural: "Departments",
    nameLabel: "Department Name",
    placeholder: "e.g. Department of Nursing, School of Medicine",
    codePlaceholder: "e.g. UHAS-SON",
  },
  unit: {
    label: "Unit",
    plural: "Units",
    nameLabel: "Unit Name",
    placeholder: "e.g. Transport & Fleet Unit, Estates Unit",
    codePlaceholder: "e.g. UHAS-TRANS",
  },
  directorate: {
    label: "Directorate",
    plural: "Directorates",
    nameLabel: "Directorate Name",
    placeholder: "e.g. Directorate of ICT, Directorate of Finance",
    codePlaceholder: "e.g. UHAS-ICT",
  },
  institute: {
    label: "Institute",
    plural: "Institutes",
    nameLabel: "Institute Name",
    placeholder: "e.g. Institute of Health Research",
    codePlaceholder: "e.g. UHAS-IHR",
  },
};

export function CreateDepartmentsBuilder({
  existingCount,
  existingCodes,
}: {
  existingCount: number;
  existingCodes: string[];
}) {
  const router = useRouter();
  const [orgType, setOrgType] = useState<OrgType>("department");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [staged, setStaged] = useState<StagedOrgItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const meta = TYPE_META[orgType];
  const existingCodeSet = new Set(existingCodes.map((c) => c.toUpperCase()));

  function handleAddToList(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    const trimmedName = name.trim();
    const normalizedCode = code.trim().toUpperCase();

    if (!trimmedName) {
      setError(`Enter the ${meta.nameLabel.toLowerCase()} before adding.`);
      return;
    }

    const dupName = staged.some(
      (item) => item.org_type === orgType && item.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (dupName) {
      setError(`"${trimmedName}" is already in your pending ${meta.label.toLowerCase()} list.`);
      return;
    }

    if (normalizedCode) {
      if (existingCodeSet.has(normalizedCode)) {
        setError(`Code "${normalizedCode}" already exists in the system.`);
        return;
      }
      if (staged.some((item) => item.code === normalizedCode)) {
        setError(`Code "${normalizedCode}" is already used in your pending list.`);
        return;
      }
    }

    setStaged((prev) => [
      ...prev,
      {
        tempId: crypto.randomUUID(),
        org_type: orgType,
        name: trimmedName,
        code: normalizedCode,
      },
    ]);
    setName("");
    setCode("");
  }

  function handleRemoveItem(tempId: string) {
    setStaged((prev) => prev.filter((item) => item.tempId !== tempId));
  }

  async function handleSaveAll() {
    if (staged.length === 0) return;
    setError(null);
    setSavedNotice(null);
    setSaving(true);

    try {
      const res = await fetch("/api/v1/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: staged.map((item) => ({
            name: item.name,
            org_type: item.org_type,
            code: item.code || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save the list.");
        return;
      }

      const savedCount = data.count ?? staged.length;
      setStaged([]);
      setSavedNotice(`Saved ${savedCount} organization ${savedCount === 1 ? "entry" : "entries"} successfully.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const countByType = {
    department: staged.filter((s) => s.org_type === "department").length,
    unit: staged.filter((s) => s.org_type === "unit").length,
    directorate: staged.filter((s) => s.org_type === "directorate").length,
    institute: staged.filter((s) => s.org_type === "institute").length,
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.35rem", letterSpacing: "-0.025em" }}>
            Create departments, units, directorates &amp; institutes
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Add each department, unit, directorate, or institute one by one to your list, then save all of them at once.
            ({existingCount} currently in the system)
          </p>
        </div>
        <Link className="btn btn-secondary" href="/admin/departments">
          &larr; Back to list
        </Link>
      </div>

      <div className="card">
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: 8 }}>
            1. Choose category to add
          </label>
          <div className="row" style={{ gap: 8 }}>
            {(["department", "unit", "directorate", "institute"] as OrgType[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`nav-pill ${orgType === t ? "nav-pill-active" : ""}`}
                style={{
                  border: orgType === t ? "1px solid var(--accent-primary)" : "1px solid var(--border-strong)",
                }}
                onClick={() => {
                  setOrgType(t);
                  setError(null);
                }}
              >
                {TYPE_META[t].label}
                {countByType[t] > 0 ? ` (${countByType[t]})` : ""}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleAddToList}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="org-name">{meta.nameLabel}</label>
              <input
                id="org-name"
                required
                placeholder={meta.placeholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="org-code">{meta.label} Code (optional)</label>
              <input
                id="org-code"
                placeholder={meta.codePlaceholder}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          </div>

          {error && <p className="error">{error}</p>}

          <button className="btn btn-secondary" type="submit">
            + Add {meta.label.toLowerCase()} to list
          </button>
        </form>
      </div>

      {savedNotice && (
        <div className="card status-banner-ok">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <strong style={{ color: "var(--uhas-forest-900)" }}>{savedNotice}</strong>
            <div className="row" style={{ gap: 8 }}>
              <Link className="btn btn-secondary" href="/admin/departments">
                View all departments
              </Link>
              <Link className="btn" href="/admin/users">
                Assign driver account
              </Link>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Pending list to save ({staged.length})</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
              Add as many departments, units, directorates, and institutes as you need, then click Save all.
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {staged.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={() => setStaged([])}
              >
                Clear list
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={saving || staged.length === 0}
              onClick={handleSaveAll}
            >
              {saving ? "Saving all..." : `Save all (${staged.length})`}
            </button>
          </div>
        </div>

        {staged.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            Nothing added yet. Select a category above, type the name, and click <strong>+ Add to list</strong>.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Category</th>
                  <th>Name</th>
                  <th>Code</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {staged.map((item, idx) => (
                  <tr key={item.tempId}>
                    <td className="num">{idx + 1}</td>
                    <td>
                      <span className="badge">{TYPE_META[item.org_type].label}</span>
                    </td>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td>{item.code ? <code>{item.code}</code> : <span className="muted">-</span>}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => handleRemoveItem(item.tempId)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
