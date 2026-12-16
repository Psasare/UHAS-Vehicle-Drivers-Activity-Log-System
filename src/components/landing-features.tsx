"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  ListChecks,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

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
  const prefersReducedMotion = useReducedMotion();

  return (
    <main id="features" className="container landing-features-section">
      <section className="feature-band" aria-label="System workflows">
        <motion.div
          className="feature-panel landing-feature-panel"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
        >
          <h2 className="section-title">What UHAS drivers record each day</h2>
          <p className="muted" style={{ margin: 0 }}>
            Log full shifts from a phone, replacing paper logbooks and scattered receipts across UHAS units.
          </p>
          <ul className="feature-list">
            {DRIVER_FEATURES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.li
                  key={item.title}
                  className="landing-feature-item"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: 0.5,
                    ease: EASE_OUT_EXPO,
                    delay: 0.08 + idx * 0.08,
                  }}
                >
                  <span className="feature-icon landing-feature-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={1.85} />
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted">{item.description}</div>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </motion.div>

        <motion.div
          className="feature-panel landing-feature-panel"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.65, ease: EASE_OUT_EXPO, delay: 0.1 }}
        >
          <h2 className="section-title">What Transport, Finance, and Heads of Department get</h2>
          <p className="muted" style={{ margin: 0 }}>
            Verified logs, expenses, and repairs archived by department and ready for university reporting.
          </p>
          <ul className="feature-list">
            {MANAGEMENT_FEATURES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.li
                  key={item.title}
                  className="landing-feature-item"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: 0.5,
                    ease: EASE_OUT_EXPO,
                    delay: 0.14 + idx * 0.08,
                  }}
                >
                  <span className="feature-icon landing-feature-icon" aria-hidden="true">
                    <Icon size={18} strokeWidth={1.85} />
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted">{item.description}</div>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </motion.div>
      </section>
    </main>
  );
}
