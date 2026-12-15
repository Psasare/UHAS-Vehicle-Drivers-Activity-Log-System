"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export interface DropdownMenuOption {
  label: string;
  onClick: () => void;
  Icon?: React.ReactNode;
  tone?: "default" | "danger";
  disabled?: boolean;
}

export interface DropdownMenuProps {
  options: DropdownMenuOption[];
  children?: React.ReactNode;
  align?: "left" | "right";
  ariaLabel?: string;
  disabled?: boolean;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  openUpward: boolean;
}

const MENU_WIDTH = 196;

export function DropdownMenu({
  options,
  children,
  align = "right",
  ariaLabel,
  disabled = false,
}: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  function computePosition() {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const estimatedHeight = Math.max(options.length, 1) * 44 + 20;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    let left = align === "right" ? rect.right - MENU_WIDTH : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - MENU_WIDTH - 12));

    if (openUpward) {
      setCoords({ bottom: window.innerHeight - rect.top + 8, left, openUpward: true });
    } else {
      setCoords({ top: rect.bottom + 8, left, openUpward: false });
    }
  }

  function toggleDropdown() {
    if (disabled) return;
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    computePosition();
    setIsOpen(true);
  }

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (
        (triggerRef.current && triggerRef.current.contains(target)) ||
        (menuRef.current && menuRef.current.contains(target))
      ) {
        return;
      }
      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleRepositionOrClose() {
      setIsOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleRepositionOrClose, true);
    window.addEventListener("resize", handleRepositionOrClose);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleRepositionOrClose, true);
      window.removeEventListener("resize", handleRepositionOrClose);
    };
  }, [isOpen]);

  const portalTarget = typeof document !== "undefined" ? document.body : null;

  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={toggleDropdown}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          padding: "7px 12px",
          background: isOpen ? "#023c14" : "rgba(2, 60, 20, 0.9)",
          color: "#ffffff",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          borderRadius: 11,
          fontFamily: "var(--font-montserrat), system-ui, sans-serif",
          fontSize: "0.8rem",
          fontWeight: 600,
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.55 : 1,
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          boxShadow: isOpen
            ? "0 6px 20px rgba(2, 60, 20, 0.28)"
            : "0 2px 10px rgba(2, 60, 20, 0.16)",
          transition: "background-color 180ms ease, box-shadow 180ms ease, transform 140ms ease",
          whiteSpace: "nowrap",
        }}
      >
        <span>{children ?? "Actions"}</span>
        <motion.span
          style={{ display: "inline-flex", alignItems: "center" }}
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.35, ease: "easeInOut", type: "spring" }}
        >
          <ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
        </motion.span>
      </button>

      {portalTarget &&
        createPortal(
          <AnimatePresence>
            {isOpen && coords && (
              <motion.div
                ref={menuRef}
                role="menu"
                initial={{
                  y: coords.openUpward ? 6 : -6,
                  scale: 0.95,
                  opacity: 0,
                  filter: "blur(10px)",
                }}
                animate={{
                  y: 0,
                  scale: 1,
                  opacity: 1,
                  filter: "blur(0px)",
                }}
                exit={{
                  y: coords.openUpward ? 6 : -6,
                  scale: 0.95,
                  opacity: 0,
                  filter: "blur(10px)",
                }}
                transition={{ duration: 0.38, ease: "circInOut", type: "spring" }}
                style={{
                  position: "fixed",
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  transformOrigin: coords.openUpward ? "bottom right" : "top right",
                  zIndex: 9999,
                  width: MENU_WIDTH,
                  padding: 6,
                  background: "rgba(2, 42, 16, 0.92)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  borderRadius: 14,
                  boxShadow: "0 18px 40px rgba(2, 30, 12, 0.3), 0 2px 8px rgba(0, 0, 0, 0.16)",
                  backdropFilter: "blur(14px)",
                  WebkitBackdropFilter: "blur(14px)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  fontFamily: "var(--font-montserrat), system-ui, sans-serif",
                }}
              >
                {options.length > 0 ? (
                  options.map((option, index) => {
                    const isDanger = option.tone === "danger";
                    return (
                      <motion.button
                        key={option.label}
                        type="button"
                        role="menuitem"
                        disabled={option.disabled}
                        initial={{
                          opacity: 0,
                          x: 10,
                          scale: 0.95,
                          filter: "blur(8px)",
                        }}
                        animate={{
                          opacity: option.disabled ? 0.45 : 1,
                          x: 0,
                          scale: 1,
                          filter: "blur(0px)",
                        }}
                        exit={{
                          opacity: 0,
                          x: 10,
                          scale: 0.95,
                          filter: "blur(8px)",
                        }}
                        transition={{
                          duration: 0.32,
                          delay: index * 0.055,
                          ease: "easeInOut",
                          type: "spring",
                        }}
                        whileHover={
                          option.disabled
                            ? undefined
                            : {
                                backgroundColor: isDanger
                                  ? "rgba(220, 38, 38, 0.28)"
                                  : "rgba(255, 255, 255, 0.13)",
                                transition: { duration: 0.2, ease: "easeInOut" },
                              }
                        }
                        whileTap={
                          option.disabled
                            ? undefined
                            : {
                                scale: 0.96,
                                transition: { duration: 0.15, ease: "easeInOut" },
                              }
                        }
                        onClick={() => {
                          if (option.disabled) return;
                          setIsOpen(false);
                          option.onClick();
                        }}
                        style={{
                          width: "100%",
                          padding: "9px 11px",
                          border: "none",
                          borderRadius: 9,
                          background: "transparent",
                          color: isDanger ? "#fecaca" : "#ffffff",
                          fontSize: "0.82rem",
                          fontWeight: 600,
                          textAlign: "left",
                          display: "flex",
                          alignItems: "center",
                          gap: 9,
                          cursor: option.disabled ? "not-allowed" : "pointer",
                        }}
                      >
                        {option.Icon && (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              color: isDanger ? "#fca5a5" : "#f3ec18",
                              flexShrink: 0,
                            }}
                          >
                            {option.Icon}
                          </span>
                        )}
                        <span>{option.label}</span>
                      </motion.button>
                    );
                  })
                ) : (
                  <div style={{ padding: "8px 12px", color: "rgba(255,255,255,0.72)", fontSize: "0.78rem" }}>
                    No actions
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          portalTarget
        )}
    </div>
  );
}
