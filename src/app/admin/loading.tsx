export default function AdminSectionLoading() {
  return (
    <div style={{ display: "grid", gap: 18 }} aria-busy="true" aria-label="Loading section">
      <div className="grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card" style={{ padding: "18px 20px" }}>
            <div className="admin-skeleton" style={{ width: "48%", height: 12, marginBottom: 12 }} />
            <div className="admin-skeleton" style={{ width: "36%", height: 28 }} />
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 22 }}>
        <div className="admin-skeleton" style={{ width: 220, height: 18, marginBottom: 18 }} />
        <div style={{ display: "grid", gap: 12 }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="admin-skeleton" style={{ width: "100%", height: 42, borderRadius: 10 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
