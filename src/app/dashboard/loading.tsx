export default function DashboardLoading() {
  return (
    <main className="admin-shell">
      <div className="admin-shell-body">
        <aside className="admin-sidebar" aria-hidden="true">
          <div className="admin-sidebar-head">
            <div className="admin-skeleton" style={{ width: "70%", height: 14, marginBottom: 8 }} />
            <div className="admin-skeleton" style={{ width: "50%", height: 11 }} />
          </div>
          <div className="admin-sidebar-scroll">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="admin-skeleton" style={{ width: "100%", height: 34, borderRadius: 10 }} />
            ))}
          </div>
        </aside>
        <div className="admin-shell-content">
          <div style={{ display: "grid", gap: 18 }}>
            <div className="card" style={{ padding: 24 }}>
              <div className="admin-skeleton" style={{ width: "36%", height: 22, marginBottom: 12 }} />
              <div className="admin-skeleton" style={{ width: "58%", height: 14 }} />
            </div>
            <div className="grid">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="card" style={{ padding: 18 }}>
                  <div className="admin-skeleton" style={{ width: "52%", height: 12, marginBottom: 10 }} />
                  <div className="admin-skeleton" style={{ width: "34%", height: 26 }} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
