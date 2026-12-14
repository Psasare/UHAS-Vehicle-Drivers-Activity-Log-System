import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { BrandHeader } from "@/components/uhas-brand";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  return (
    <>
      <BrandHeader
        subtitle="Vehicle & Driver Activity Log"
        rightSlot={
          session?.user ? (
            <>
              <Link className="btn btn-secondary" href="/driver">
                Driver logbook
              </Link>
              <Link className="btn" href="/dashboard">
                Open dashboard
              </Link>
            </>
          ) : (
            <Link className="btn" href="/auth/sign-in">
              Sign in
            </Link>
          )
        }
      />

      <main className="container">
        <section className="hero-stage">
          <div className="hero-badge">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--uhas-gold-400)"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z" />
              <circle cx="12" cy="10" r="2.4" />
            </svg>
            University of Health and Allied Sciences, Ho
          </div>

          <h1 className="hero-title">Daily activity and expense logs for UHAS drivers.</h1>
          <p className="hero-lead">
            Record every shift, vehicle condition check, official duty, fuel purchase, and day-to-day car expense on
            assigned university vehicles, from washing, tolls, and tyre repairs to workshop servicing and monthly
            department summaries.
          </p>

          <div className="row hero-cta-row" style={{ gap: 14 }}>
            {session?.user ? (
              <>
                <Link className="btn btn-hero-gold" href="/driver">
                  Open driver logbook
                  <span className="btn-arrow" aria-hidden="true">
                    &rarr;
                  </span>
                </Link>
                <Link className="btn btn-hero-ghost" href="/driver/expenses">
                  Log vehicle expense
                </Link>
                <Link className="btn btn-hero-ghost" href="/dashboard">
                  Dashboard
                </Link>
              </>
            ) : (
              <Link className="btn btn-hero-gold" href="/auth/sign-in">
                Sign in
                <span className="btn-arrow" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            )}
          </div>
        </section>

        <section className="feature-band" aria-label="System workflows">
          <div className="feature-panel">
            <h2 className="section-title">What UHAS drivers record each day</h2>
            <p className="muted" style={{ margin: 0 }}>
              Drivers log their full working day directly from their phone, replacing paper logbooks and scattered
              receipts across departments, directorates, and institutes.
            </p>
            <ul className="feature-list">
              <li>
                <span className="feature-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="12" cy="12" r="9" />
                  </svg>
                </span>
                <div>
                  <strong>Opening check-in and vehicle inspection</strong>
                  <div className="muted">
                    Log opening and closing odometer readings plus a quick tyre, brake, light, fluid, and body check
                    that notifies the Transport Officer when faults appear.
                  </div>
                </div>
              </li>
              <li>
                <span className="feature-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M5 7h14M5 12h14M5 17h9" strokeLinecap="round" />
                  </svg>
                </span>
                <div>
                  <strong>Daily duties, errands, and official runs</strong>
                  <div className="muted">
                    Record staff transport, clinical outreach, deliveries, passengers carried, start and end places, and
                    activity notes, even without mobile signal.
                  </div>
                </div>
              </li>
              <li>
                <span className="feature-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="M3 10h18" />
                  </svg>
                </span>
                <div>
                  <strong>All daily expenses on the assigned vehicle</strong>
                  <div className="muted">
                    Capture fuel purchases, washing, tolls, parking, tyre repairs, lubricants, spare parts, and workshop
                    bills with compressed receipt photos.
                  </div>
                </div>
              </li>
            </ul>
          </div>

          <div className="feature-panel">
            <h2 className="section-title">What Transport, Finance, and Heads of Department get</h2>
            <p className="muted" style={{ margin: 0 }}>
              Every driver log, vehicle expense, and repair record is verified, archived with its department, and ready
              for university reporting.
            </p>
            <ul className="feature-list">
              <li>
                <span className="feature-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M12 3v18M5 8h14M5 16h14" strokeLinecap="round" />
                  </svg>
                </span>
                <div>
                  <strong>Expense approvals and cost history per vehicle</strong>
                  <div className="muted">
                    Approve, reject, or request corrections on driver-submitted fuel, repair, and daily expense entries
                    with full receipt visibility.
                  </div>
                </div>
              </li>
              <li>
                <span className="feature-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M12 3l8 4v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V7l8-4z" />
                  </svg>
                </span>
                <div>
                  <strong>Service schedules, license expiry, and audit trail</strong>
                  <div className="muted">
                    Track upcoming vehicle servicing, driver license and insurance renewals, unusual claims, and an
                    immutable history of every change.
                  </div>
                </div>
              </li>
              <li>
                <span className="feature-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M7 3h7l5 5v13H7V3z" />
                    <path d="M14 3v5h5" />
                  </svg>
                </span>
                <div>
                  <strong>Department-scoped Excel and PDF reports</strong>
                  <div className="muted">
                    Department Heads view only their own unit&apos;s vehicles and expenses; Management and Internal
                    Audit export university-wide summaries in one click.
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </section>
      </main>
    </>
  );
}
