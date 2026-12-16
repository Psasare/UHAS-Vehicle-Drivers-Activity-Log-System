"use client";

import { useRef } from "react";
import Link from "next/link";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  ListChecks,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

interface LandingShowcaseProps {
  isSignedIn: boolean;
}

const EASE_EDITORIAL: [number, number, number, number] = [0.22, 1, 0.36, 1];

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

const OVERSIGHT_FEATURES = [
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

export function LandingShowcase({ isSignedIn }: LandingShowcaseProps) {
  const heroRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const bgY = useTransform(scrollYProgress, [0, 1], ["0%", "14%"]);
  const bgScale = useTransform(scrollYProgress, [0, 1], [1.02, 1.1]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, 48]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.75], [1, 0.25]);
  const cueOpacity = useTransform(scrollYProgress, [0, 0.2], [1, 0]);

  const headlineLines = [
    { key: "line-1", content: "Daily activity" },
    { key: "line-2", content: "and expense logs" },
    {
      key: "line-3",
      content: (
        <>
          for <span className="landing-hero-accent">UHAS drivers.</span>
        </>
      ),
    },
  ];

  return (
    <>
      <section
        ref={heroRef}
        className="landing-hero"
        aria-label="UHAS Fleet Operations"
      >
        <motion.div
          className="landing-hero-bg"
          role="img"
          aria-label="UHAS institutional fleet vehicles"
          initial={prefersReducedMotion ? false : { scale: 1.09, opacity: 0.85 }}
          animate={{ scale: 1.02, opacity: 1 }}
          transition={{ duration: 1.35, ease: EASE_EDITORIAL }}
          style={prefersReducedMotion ? undefined : { y: bgY, scale: bgScale }}
        />
        <div className="landing-hero-scrim" aria-hidden="true" />

        <div className="landing-hero-inner">
          <motion.div
            className="landing-hero-copy"
            style={
              prefersReducedMotion
                ? undefined
                : { y: copyY, opacity: copyOpacity }
            }
          >
            <motion.div
              className="landing-hero-pill"
              initial={
                prefersReducedMotion
                  ? false
                  : { opacity: 0, y: 16, filter: "blur(6px)" }
              }
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.65, ease: EASE_EDITORIAL }}
            >
              <span className="landing-hero-pill-line" aria-hidden="true" />
              <span>UHAS FLEET OPERATIONS</span>
            </motion.div>

            <h1 className="landing-hero-title">
              {headlineLines.map((line, index) => (
                <span key={line.key} className="landing-hero-line-mask">
                  <motion.span
                    className="landing-hero-line"
                    initial={
                      prefersReducedMotion
                        ? false
                        : { y: "105%", opacity: 0 }
                    }
                    animate={{ y: "0%", opacity: 1 }}
                    transition={{
                      duration: 0.78,
                      delay: 0.14 + index * 0.11,
                      ease: EASE_EDITORIAL,
                    }}
                  >
                    {line.content}
                  </motion.span>
                </span>
              ))}
            </h1>

            <motion.div
              className="landing-hero-actions"
              initial={
                prefersReducedMotion ? false : { opacity: 0, y: 20 }
              }
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.68,
                delay: 0.52,
                ease: EASE_EDITORIAL,
              }}
            >
              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.02 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
              >
                {isSignedIn ? (
                  <Link className="landing-btn-primary" href="/dashboard">
                    <span>Open workspace</span>
                    <ArrowRight size={16} className="btn-arrow" />
                  </Link>
                ) : (
                  <Link className="landing-btn-primary" href="/auth/sign-in">
                    <span>Sign in</span>
                    <ArrowRight size={16} className="btn-arrow" />
                  </Link>
                )}
              </motion.div>

              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.02 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
              >
                <a className="landing-btn-glass" href="#features">
                  Explore features
                </a>
              </motion.div>
            </motion.div>
          </motion.div>
        </div>

        <motion.a
          href="#features"
          className="landing-scroll-cue"
          aria-label="Scroll to system features"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.85, ease: EASE_EDITORIAL }}
          style={prefersReducedMotion ? undefined : { opacity: cueOpacity }}
        >
          <span>Explore workflows</span>
          <motion.span
            className="landing-scroll-cue-icon"
            animate={prefersReducedMotion ? undefined : { y: [0, 4, 0] }}
            transition={{
              duration: 1.9,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          >
            <ChevronDown size={15} strokeWidth={2.2} />
          </motion.span>
        </motion.a>
      </section>

      <main id="features" className="container landing-features-section">
        <motion.div
          className="landing-features-intro"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.6, ease: EASE_EDITORIAL }}
        >
          <span className="landing-section-eyebrow">Built for UHAS Transport</span>
          <p className="landing-section-lead">
            One connected platform linking daily field logs from drivers with verified oversight for Transport, Finance, and Department Heads.
          </p>
        </motion.div>

        <section className="landing-feature-grid" aria-label="System workflows">
          <motion.div
            className="landing-feature-card"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.18 }}
            transition={{ duration: 0.65, ease: EASE_EDITORIAL }}
          >
            <div className="landing-feature-card-bar landing-feature-card-bar-emerald" aria-hidden="true" />
            <span className="landing-card-tag landing-card-tag-emerald">
              Driver Workflow
            </span>
            <h2 className="landing-card-heading">What UHAS drivers record each day</h2>
            <p className="landing-card-sub">
              Log full shifts from a phone, replacing paper logbooks and scattered receipts across UHAS units.
            </p>

            <ul className="landing-feature-list">
              {DRIVER_FEATURES.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.li
                    key={item.title}
                    className="landing-feature-item"
                    initial={prefersReducedMotion ? false : { opacity: 0, x: -12 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{
                      duration: 0.45,
                      delay: 0.12 + idx * 0.09,
                      ease: EASE_EDITORIAL,
                    }}
                    whileHover={prefersReducedMotion ? undefined : { x: 4 }}
                  >
                    <span className="landing-feature-icon" aria-hidden="true">
                      <Icon size={18} strokeWidth={1.9} />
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
            className="landing-feature-card"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.18 }}
            transition={{ duration: 0.65, delay: 0.1, ease: EASE_EDITORIAL }}
          >
            <div className="landing-feature-card-bar landing-feature-card-bar-gold" aria-hidden="true" />
            <span className="landing-card-tag landing-card-tag-gold">
              Oversight &amp; Reporting
            </span>
            <h2 className="landing-card-heading">
              What Transport, Finance, and Heads of Department get
            </h2>
            <p className="landing-card-sub">
              Verified logs, expenses, and repairs archived by department and ready for university reporting.
            </p>

            <ul className="landing-feature-list">
              {OVERSIGHT_FEATURES.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.li
                    key={item.title}
                    className="landing-feature-item"
                    initial={prefersReducedMotion ? false : { opacity: 0, x: -12 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{
                      duration: 0.45,
                      delay: 0.18 + idx * 0.09,
                      ease: EASE_EDITORIAL,
                    }}
                    whileHover={prefersReducedMotion ? undefined : { x: 4 }}
                  >
                    <span className="landing-feature-icon" aria-hidden="true">
                      <Icon size={18} strokeWidth={1.9} />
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

        <motion.footer
          className="landing-footer"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.55, ease: EASE_EDITORIAL }}
        >
          <span className="muted">
            University of Health and Allied Sciences, Ho &middot; Vehicle &amp; Driver Activity Log System
          </span>
          <Link
            className="landing-footer-link"
            href={isSignedIn ? "/dashboard" : "/auth/sign-in"}
          >
            <span>{isSignedIn ? "Open workspace" : "Sign in to portal"}</span>
            <ArrowRight size={14} className="btn-arrow" />
          </Link>
        </motion.footer>
      </main>
    </>
  );
}
