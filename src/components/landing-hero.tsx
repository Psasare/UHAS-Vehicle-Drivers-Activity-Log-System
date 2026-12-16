"use client";

import { useRef } from "react";
import Link from "next/link";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { ArrowRight } from "lucide-react";

interface LandingHeroProps {
  isSignedIn: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function LandingHero({ isSignedIn }: LandingHeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  // Smooth spring-damped pointer depth
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const smoothBgX = useSpring(pointerX, { stiffness: 65, damping: 22, mass: 0.7 });
  const smoothBgY = useSpring(pointerY, { stiffness: 65, damping: 22, mass: 0.7 });

  function handleMouseMove(e: React.MouseEvent<HTMLElement>) {
    if (prefersReducedMotion || !sectionRef.current) return;
    const rect = sectionRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    pointerX.set((0.5 - nx) * 24);
    pointerY.set((0.5 - ny) * 16);
  }

  function handleMouseLeave() {
    pointerX.set(0);
    pointerY.set(0);
  }

  return (
    <section
      ref={sectionRef}
      className="landing-hero"
      aria-label="UHAS Fleet Operations"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Pointer depth + slow cinematic Ken Burns background */}
      <motion.div
        className="landing-hero-bg-layer"
        style={
          prefersReducedMotion
            ? undefined
            : {
                x: smoothBgX,
                y: smoothBgY,
              }
        }
        aria-hidden="true"
      >
        <motion.div
          className="landing-hero-bg"
          role="img"
          aria-label="UHAS institutional fleet vehicles"
          initial={prefersReducedMotion ? { scale: 1.04, opacity: 1 } : { scale: 1.13, opacity: 0.45 }}
          animate={
            prefersReducedMotion
              ? { scale: 1.04, opacity: 1 }
              : {
                  scale: [1.05, 1.09, 1.05],
                  opacity: 1,
                }
          }
          transition={
            prefersReducedMotion
              ? { duration: 0.2 }
              : {
                  opacity: { duration: 1.1, ease: EASE_OUT_EXPO },
                  scale: {
                    duration: 18,
                    ease: "easeInOut",
                    repeat: Infinity,
                    repeatType: "mirror",
                  },
                }
          }
        />
      </motion.div>

      {/* Atmospheric editorial scrim */}
      <div className="landing-hero-scrim" aria-hidden="true" />

      {/* Centered choreographed hero copy */}
      <div className="landing-hero-inner">
        <div className="landing-hero-copy">
          <motion.div
            className="landing-hero-pill"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.65, ease: EASE_OUT_EXPO, delay: 0.08 }}
            whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
          >
            <motion.span
              className="landing-hero-pill-line"
              aria-hidden="true"
              initial={prefersReducedMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.65, ease: EASE_OUT_EXPO, delay: 0.28 }}
              style={{ transformOrigin: "left center" }}
            />
            <span>UHAS FLEET OPERATIONS</span>
          </motion.div>

          <h1 className="landing-hero-title">
            <span className="landing-hero-line-mask">
              <motion.span
                className="landing-hero-line"
                initial={prefersReducedMotion ? false : { y: "105%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.78, ease: EASE_OUT_EXPO, delay: 0.18 }}
              >
                Daily Activity
              </motion.span>
            </span>
            <span className="landing-hero-line-mask">
              <motion.span
                className="landing-hero-line"
                initial={prefersReducedMotion ? false : { y: "105%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.78, ease: EASE_OUT_EXPO, delay: 0.3 }}
              >
                And Expense Logs
              </motion.span>
            </span>
            <span className="landing-hero-line-mask">
              <motion.span
                className="landing-hero-line"
                initial={prefersReducedMotion ? false : { y: "105%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.78, ease: EASE_OUT_EXPO, delay: 0.42 }}
              >
                For <span className="landing-hero-accent">UHAS Drivers.</span>
              </motion.span>
            </span>
          </h1>

          <motion.div
            className="landing-hero-actions"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.72, ease: EASE_OUT_EXPO, delay: 0.56 }}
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
        </div>
      </div>
    </section>
  );
}
