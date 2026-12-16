"use client";

import { useRef } from "react";
import Link from "next/link";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { ArrowRight, ChevronDown } from "lucide-react";

interface LandingHeroProps {
  isSignedIn: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function LandingHero({ isSignedIn }: LandingHeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  // Scroll-linked parallax depth
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });

  const bgScrollY = useTransform(scrollYProgress, [0, 1], [0, 110]);
  const copyScrollY = useTransform(scrollYProgress, [0, 1], [0, 52]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.78], [1, 0.18]);
  const scrollCueOpacity = useTransform(scrollYProgress, [0, 0.16], [1, 0]);

  // Smooth spring-damped pointer parallax & ambient spotlight
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const spotX = useMotionValue(50);
  const spotY = useMotionValue(45);

  const smoothBgX = useSpring(pointerX, { stiffness: 65, damping: 22, mass: 0.7 });
  const smoothBgY = useSpring(pointerY, { stiffness: 65, damping: 22, mass: 0.7 });
  const combinedBgY = useTransform(
    [bgScrollY, smoothBgY],
    ([scrollVal, mouseVal]) => (scrollVal as number) + (mouseVal as number),
  );
  const smoothSpotX = useSpring(spotX, { stiffness: 90, damping: 26 });
  const smoothSpotY = useSpring(spotY, { stiffness: 90, damping: 26 });

  const spotlightBackground = useMotionTemplate`radial-gradient(560px circle at ${smoothSpotX}% ${smoothSpotY}%, rgba(236, 201, 60, 0.13), rgba(14, 116, 59, 0.11) 42%, transparent 72%)`;

  function handleMouseMove(e: React.MouseEvent<HTMLElement>) {
    if (prefersReducedMotion || !sectionRef.current) return;
    const rect = sectionRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    pointerX.set((0.5 - nx) * 24);
    pointerY.set((0.5 - ny) * 16);
    spotX.set(nx * 100);
    spotY.set(ny * 100);
  }

  function handleMouseLeave() {
    pointerX.set(0);
    pointerY.set(0);
    spotX.set(50);
    spotY.set(45);
  }

  function scrollToFeatures(e: React.MouseEvent<HTMLAnchorElement>) {
    const el = document.getElementById("features");
    if (el) {
      e.preventDefault();
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <section
      ref={sectionRef}
      className="landing-hero"
      aria-label="UHAS Fleet Operations"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Multi-layer parallax + slow cinematic Ken Burns background */}
      <motion.div
        className="landing-hero-bg-layer"
        style={
          prefersReducedMotion
            ? undefined
            : {
                x: smoothBgX,
                y: combinedBgY,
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

      {/* Subtle interactive spotlight responding to cursor position */}
      {!prefersReducedMotion && (
        <motion.div
          className="landing-hero-spotlight"
          style={{ background: spotlightBackground }}
          aria-hidden="true"
        />
      )}

      {/* Centered choreographed hero copy */}
      <motion.div
        className="landing-hero-inner"
        style={
          prefersReducedMotion
            ? undefined
            : {
                y: copyScrollY,
                opacity: copyOpacity,
              }
        }
      >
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
                Daily activity
              </motion.span>
            </span>
            <span className="landing-hero-line-mask">
              <motion.span
                className="landing-hero-line"
                initial={prefersReducedMotion ? false : { y: "105%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.78, ease: EASE_OUT_EXPO, delay: 0.3 }}
              >
                and expense logs
              </motion.span>
            </span>
            <span className="landing-hero-line-mask">
              <motion.span
                className="landing-hero-line"
                initial={prefersReducedMotion ? false : { y: "105%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.78, ease: EASE_OUT_EXPO, delay: 0.42 }}
              >
                for <span className="landing-hero-accent">UHAS drivers.</span>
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
              <a
                className="landing-btn-glass"
                href="#features"
                onClick={scrollToFeatures}
              >
                Explore features
              </a>
            </motion.div>
          </motion.div>
        </div>
      </motion.div>

      {/* Subtle bottom scroll cue */}
      <motion.a
        href="#features"
        onClick={scrollToFeatures}
        className="landing-scroll-cue"
        aria-label="Scroll to features"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: EASE_OUT_EXPO, delay: 0.85 }}
        style={prefersReducedMotion ? undefined : { opacity: scrollCueOpacity }}
      >
        <span className="landing-scroll-cue-label">Scroll to explore</span>
        <motion.span
          className="landing-scroll-cue-icon"
          animate={prefersReducedMotion ? undefined : { y: [0, 4, 0] }}
          transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <ChevronDown size={15} strokeWidth={2.2} />
        </motion.span>
      </motion.a>
    </section>
  );
}
