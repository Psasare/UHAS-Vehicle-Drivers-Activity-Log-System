import {
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  ListChecks,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

const DRIVER_FEATURES = [
  {
    icon: CheckCircle2,
    title: "Opening check-in and vehicle inspection",
    description:
      "Odometer readings and a quick safety check that notifies Transport when faults appear.",
  },
  {
    icon: ListChecks,
    title: "Daily duties, errands, and official runs",
    description:
      "Staff transport, outreach, deliveries, passengers, places, and notes, even offline.",
  },
  {
    icon: CreditCard,
    title: "All daily expenses on the assigned vehicle",
    description:
      "Fuel, washing, tolls, tyres, lubricants, spare parts, and workshop bills with receipt photos.",
  },
] as const;

const MANAGEMENT_FEATURES = [
  {
    icon: SlidersHorizontal,
    title: "Expense approvals and cost history per vehicle",
    description:
      "Approve, reject, or request fixes on fuel, repair, and daily expense receipts.",
  },
  {
    icon: ShieldCheck,
    title: "Service schedules, license expiry, and audit trail",
    description:
      "Track servicing, license and insurance renewals, unusual claims, and full change history.",
  },
  {
    icon: FileSpreadsheet,
    title: "Department-scoped Excel and PDF reports",
    description:
      "Unit-scoped views for Heads; one-click university-wide Excel and PDF exports for Audit.",
  },
] as const;

export function LandingFeatures() {
  return (
    <main id="features" className="container landing-features-section">
      <section className="feature-band" aria-label="System workflows">
        <div className="feature-panel landing-feature-panel">
          <h2 className="section-title">What UHAS drivers record each day</h2>
          <p className="muted" style={{ margin: 0 }}>
            Log full shifts from a phone, replacing paper logbooks and scattered receipts across UHAS units.
          </p>
          <ul className="feature-list">
            {DRIVER_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="landing-feature-item">
                  <span className="feature-icon landing-feature-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={1.85} />
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted">{item.description}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="feature-panel landing-feature-panel">
          <h2 className="section-title">What Transport, Finance, and Heads of Department get</h2>
          <p className="muted" style={{ margin: 0 }}>
            Verified logs, expenses, and repairs archived by department and ready for university reporting.
          </p>
          <ul className="feature-list">
            {MANAGEMENT_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="landing-feature-item">
                  <span className="feature-icon landing-feature-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={1.85} />
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted">{item.description}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </main>
  );
}
