"use client";

import { useEffect } from "react";
import { ExternalLink, X } from "lucide-react";

export function ReceiptModal({
  url,
  title,
  onClose,
}: {
  url: string | null;
  title: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!url) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [url, onClose]);

  if (!url) return null;

  return (
    <div
      className="receipt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="receipt-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
          <strong style={{ fontSize: "0.98rem" }}>{title}</strong>
          <div className="row" style={{ gap: 8 }}>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary"
              style={{ padding: "6px 10px", fontSize: "0.8rem" }}
            >
              <ExternalLink size={14} />
              <span>Open original</span>
            </a>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: "6px 10px", fontSize: "0.8rem" }}
              onClick={onClose}
            >
              <X size={15} />
              <span>Close</span>
            </button>
          </div>
        </div>
        <img src={url} alt={title} className="receipt-modal-img" />
      </div>
    </div>
  );
}
