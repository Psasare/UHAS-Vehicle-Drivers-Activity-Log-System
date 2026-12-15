"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export interface SelectMenuOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectMenuProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  compact?: boolean;
}

interface PanelCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export function SelectMenu({
  id,
  value,
  onChange,
  options,
  placeholder = "Select an option",
  required = false,
  disabled = false,
  ariaLabel,
  compact = false,
}: SelectMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<PanelCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  function computePosition() {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = Math.max(rect.width, compact ? 96 : 180);
    const estimatedHeight = Math.min(Math.max(options.length, 1) * 40 + 18, 290);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
    }

    if (openUpward) {
      setCoords({
        bottom: window.innerHeight - rect.top + 6,
        left,
        width,
        openUpward: true,
      });
    } else {
      setCoords({
        top: rect.bottom + 6,
        left,
        width,
        openUpward: false,
      });
    }
  }

  function toggleOpen() {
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

    function handleScroll(event: Event) {
      const target = event.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      setIsOpen(false);
    }

    function handleResize() {
      setIsOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [isOpen]);

  const portalTarget = typeof document !== "undefined" ? document.body : null;
  const displayLabel = selectedOption ? selectedOption.label : placeholder;
  const isPlaceholder = !selectedOption || (selectedOption.value === "" && !value);

  return (
    <div style={{ position: "relative", width: compact ? "auto" : "100%" }}>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          style={{
            position: "absolute",
            inset: 0,
            opacity: 0,
            pointerEvents: "none",
            width: "100%",
            height: "100%",
          }}
        />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        style={{
          width: compact ? "auto" : "100%",
          minWidth: compact ? 84 : undefined,
          minHeight: compact ? 34 : 44,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: compact ? "6px 10px" : "10px 13px",
          borderRadius: compact ? 8 : "var(--radius-control, 12px)",
          border: isOpen ? "1px solid var(--accent-primary, #0e743b)" : "1px solid var(--border-strong, rgba(2, 60, 20, 0.2))",
          background: disabled ? "var(--bg-surface-subtle, #f4f7f5)" : "var(--bg-surface, #ffffff)",
          color: isPlaceholder ? "var(--text-secondary, #5d6e64)" : "var(--text-primary, #0e1b13)",
          fontFamily: "var(--font-montserrat), system-ui, sans-serif",
          fontSize: compact ? "0.84rem" : "0.92rem",
          lineHeight: 1.35,
          fontWeight: isPlaceholder ? 400 : 500,
          textAlign: "left",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.65 : 1,
          boxShadow: isOpen ? "var(--shadow-focus, 0 0 0 3px rgba(14, 116, 59, 0.16))" : "none",
          transition: "border-color 180ms ease, box-shadow 180ms ease, background-color 180ms ease",
        }}
      >
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
            minWidth: 0,
          }}
        >
          {displayLabel}
        </span>
        <motion.span
          style={{
            display: "inline-flex",
            alignItems: "center",
            color: isOpen ? "var(--accent-primary, #0e743b)" : "var(--text-secondary, #5d6e64)",
            flexShrink: 0,
          }}
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.35, ease: "easeInOut", type: "spring" }}
        >
          <ChevronDown size={compact ? 15 : 17} strokeWidth={2.2} aria-hidden="true" />
        </motion.span>
      </button>

      {portalTarget &&
        createPortal(
          <AnimatePresence>
            {isOpen && coords && (
              <motion.div
                ref={menuRef}
                role="listbox"
                initial={{
                  y: coords.openUpward ? 6 : -6,
                  scale: 0.96,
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
                  scale: 0.96,
                  opacity: 0,
                  filter: "blur(10px)",
                }}
                transition={{ duration: 0.35, ease: "circInOut", type: "spring" }}
                style={{
                  position: "fixed",
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: coords.width,
                  maxHeight: 280,
                  overflowY: "auto",
                  transformOrigin: coords.openUpward ? "bottom center" : "top center",
                  zIndex: 9999,
                  padding: 6,
                  background: "rgba(2, 42, 16, 0.94)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  borderRadius: 14,
                  boxShadow: "0 18px 40px rgba(2, 30, 12, 0.3), 0 2px 8px rgba(0, 0, 0, 0.16)",
                  backdropFilter: "blur(14px)",
                  WebkitBackdropFilter: "blur(14px)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                  fontFamily: "var(--font-montserrat), system-ui, sans-serif",
                }}
              >
                {options.length > 0 ? (
                  options.map((option, index) => {
                    const isSelected = option.value === value;
                    return (
                      <motion.button
                        key={`${option.value}-${index}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={option.disabled}
                        initial={{
                          opacity: 0,
                          x: 8,
                          scale: 0.97,
                          filter: "blur(6px)",
                        }}
                        animate={{
                          opacity: option.disabled ? 0.45 : 1,
                          x: 0,
                          scale: 1,
                          filter: "blur(0px)",
                        }}
                        exit={{
                          opacity: 0,
                          x: 8,
                          scale: 0.97,
                          filter: "blur(6px)",
                        }}
                        transition={{
                          duration: 0.28,
                          delay: Math.min(index, 8) * 0.035,
                          ease: "easeInOut",
                          type: "spring",
                        }}
                        whileHover={
                          option.disabled
                            ? undefined
                            : {
                                backgroundColor: "rgba(255, 255, 255, 0.14)",
                                transition: { duration: 0.18, ease: "easeInOut" },
                              }
                        }
                        whileTap={
                          option.disabled
                            ? undefined
                            : {
                                scale: 0.98,
                                transition: { duration: 0.12, ease: "easeInOut" },
                              }
                        }
                        onClick={() => {
                          if (option.disabled) return;
                          onChange(option.value);
                          setIsOpen(false);
                          triggerRef.current?.focus();
                        }}
                        style={{
                          width: "100%",
                          padding: "9px 11px",
                          border: "none",
                          borderRadius: 9,
                          background: isSelected ? "rgba(243, 236, 24, 0.16)" : "transparent",
                          color: isSelected ? "#f3ec18" : "#ffffff",
                          fontSize: "0.84rem",
                          fontWeight: isSelected ? 700 : 500,
                          textAlign: "left",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          cursor: option.disabled ? "not-allowed" : "pointer",
                        }}
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {option.label}
                        </span>
                        {isSelected && <Check size={15} strokeWidth={2.5} style={{ flexShrink: 0 }} />}
                      </motion.button>
                    );
                  })
                ) : (
                  <div style={{ padding: "8px 12px", color: "rgba(255,255,255,0.7)", fontSize: "0.8rem" }}>
                    No options available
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
