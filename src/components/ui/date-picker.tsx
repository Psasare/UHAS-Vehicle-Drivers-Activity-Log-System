"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar } from "@/components/ui/calendar";

export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  openUpward: boolean;
}

const POPOVER_WIDTH = 312;
const POPOVER_EST_HEIGHT = 365;

function parseIsoDate(iso: string): Date | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return undefined;
  return dt;
}

function formatToIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Select date",
  required = false,
  disabled = false,
  ariaLabel,
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const selectedDate = useMemo(() => parseIsoDate(value), [value]);
  const [month, setMonth] = useState<Date>(() => selectedDate ?? new Date());

  useEffect(() => {
    if (selectedDate) {
      setMonth(selectedDate);
    }
  }, [selectedDate]);

  function computePosition() {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < POPOVER_EST_HEIGHT && rect.top > POPOVER_EST_HEIGHT;

    let left = rect.left;
    if (left + POPOVER_WIDTH > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - POPOVER_WIDTH - 12);
    }

    if (openUpward) {
      setCoords({
        bottom: window.innerHeight - rect.top + 8,
        left,
        openUpward: true,
      });
    } else {
      setCoords({
        top: rect.bottom + 8,
        left,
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
    if (selectedDate) {
      setMonth(selectedDate);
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
        (popoverRef.current && popoverRef.current.contains(target))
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
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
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

  return (
    <div style={{ position: "relative", width: "100%" }}>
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

      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          onClick={toggleOpen}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label={ariaLabel}
          style={{
            width: "100%",
            minHeight: 44,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "10px 13px",
            paddingRight: !required && value ? 38 : 13,
            borderRadius: "var(--radius-control, 12px)",
            border: isOpen
              ? "1px solid var(--accent-primary, #0e743b)"
              : "1px solid var(--border-strong, rgba(2, 60, 20, 0.2))",
            background: disabled ? "var(--bg-surface-subtle, #f4f7f5)" : "var(--bg-surface, #ffffff)",
            color: selectedDate ? "var(--text-primary, #0e1b13)" : "var(--text-secondary, #5d6e64)",
            fontFamily: "var(--font-montserrat), system-ui, sans-serif",
            fontSize: "0.92rem",
            lineHeight: 1.35,
            fontWeight: selectedDate ? 500 : 400,
            textAlign: "left",
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.65 : 1,
            boxShadow: isOpen ? "var(--shadow-focus, 0 0 0 3px rgba(14, 116, 59, 0.16))" : "none",
            transition: "border-color 180ms ease, box-shadow 180ms ease",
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
            {selectedDate ? formatDisplayDate(selectedDate) : placeholder}
          </span>
          <CalendarIcon
            size={16}
            strokeWidth={2}
            aria-hidden="true"
            style={{
              color: isOpen ? "var(--accent-primary, #0e743b)" : "var(--text-secondary, #5d6e64)",
              flexShrink: 0,
            }}
          />
        </button>

        {!required && !disabled && value && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            style={{
              position: "absolute",
              right: 34,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "var(--text-secondary, #5d6e64)",
              cursor: "pointer",
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {portalTarget &&
        createPortal(
          <AnimatePresence>
            {isOpen && coords && (
              <motion.div
                ref={popoverRef}
                role="dialog"
                aria-label="Choose date"
                initial={{
                  y: coords.openUpward ? 6 : -6,
                  scale: 0.96,
                  opacity: 0,
                  filter: "blur(8px)",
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
                  filter: "blur(8px)",
                }}
                transition={{ duration: 0.28, ease: "circInOut", type: "spring" }}
                style={{
                  position: "fixed",
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: POPOVER_WIDTH,
                  transformOrigin: coords.openUpward ? "bottom left" : "top left",
                  zIndex: 9999,
                  padding: 14,
                  background: "rgba(255, 255, 255, 0.97)",
                  border: "1px solid rgba(2, 60, 20, 0.14)",
                  borderRadius: 16,
                  boxShadow: "0 20px 44px rgba(2, 36, 14, 0.18), 0 4px 12px rgba(2, 36, 14, 0.08)",
                  backdropFilter: "blur(16px)",
                  WebkitBackdropFilter: "blur(16px)",
                  fontFamily: "var(--font-montserrat), system-ui, sans-serif",
                }}
              >
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  month={month}
                  onMonthChange={setMonth}
                  onSelect={(nextDate) => {
                    if (nextDate) {
                      onChange(formatToIsoDate(nextDate));
                      setIsOpen(false);
                      triggerRef.current?.focus();
                    }
                  }}
                />
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: "1px solid rgba(2, 60, 20, 0.1)",
                  }}
                >
                  <button
                    type="button"
                    className="uhas-cal-footer-btn"
                    onClick={() => {
                      const today = new Date();
                      onChange(formatToIsoDate(today));
                      setMonth(today);
                      setIsOpen(false);
                    }}
                  >
                    Today
                  </button>
                  {!required && (
                    <button
                      type="button"
                      className="uhas-cal-footer-btn uhas-cal-footer-muted"
                      onClick={() => {
                        onChange("");
                        setIsOpen(false);
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          portalTarget
        )}
    </div>
  );
}
