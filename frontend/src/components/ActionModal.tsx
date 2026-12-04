import { X } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

export function ActionModal({ open, title, subtitle, onClose, children }: Props) {
  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "rgba(5, 8, 9, 0.78)",
        backdropFilter: "blur(6px)",
        display: "grid",
        placeItems: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        className="auth-card"
        style={{ width: "min(540px, 100%)", maxHeight: "90vh", overflowY: "auto", gap: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>{title}</h2>
            {subtitle && (
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>{subtitle}</p>
            )}
          </div>
          <button className="btn btn-sm" onClick={onClose} aria-label="Kapat">
            <X size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
