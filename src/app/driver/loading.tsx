export default function DriverSectionLoading() {
  return (
    <div style={{ display: "grid", gap: 18 }} aria-busy="true" aria-label="Loading driver workspace">
      <div className="card" style={{ padding: 22 }}>
        <div className="admin-skeleton" style={{ width: "40%", height: 14, marginBottom: 12 }} />
        <div className="admin-skeleton" style={{ width: "65%", height: 26 }} />
      </div>
      <div className="card" style={{ padding: 22 }}>
        <div className="admin-skeleton" style={{ width: 200, height: 18, marginBottom: 16 }} />
        <div style={{ display: "grid", gap: 12 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="admin-skeleton" style={{ width: "100%", height: 44, borderRadius: 10 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
