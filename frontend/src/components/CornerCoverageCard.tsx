import { AlertTriangle, CheckCircle2, Cpu, ShieldAlert } from "lucide-react";
import type { EnvironmentCoverage } from "../types";

interface Props {
  coverage: EnvironmentCoverage;
  onOpenDevices?: () => void;
}

export function CornerCoverageCard({ coverage, onOpenDevices }: Props) {
  const validCorners = coverage.corners.filter((c) => c.quality === "valid");
  const cornerCount = validCorners.length;
  const allCornersFilled = cornerCount >= 4;
  const tempCount = validCorners.filter((c) => c.temperature !== null).length;
  const rhCount = validCorners.filter((c) => c.humidity !== null).length;
  const co2Count = validCorners.filter((c) => c.co2 !== null).length;
  const temps = validCorners.map((c) => c.temperature).filter((v): v is number => v !== null);
  const rhs = validCorners.map((c) => c.humidity).filter((v): v is number => v !== null);
  const deltaT = temps.length >= 2 ? (Math.max(...temps) - Math.min(...temps)).toFixed(1) : null;
  const deltaRh = rhs.length >= 2 ? (Math.max(...rhs) - Math.min(...rhs)).toFixed(1) : null;

  return (
    <div className="card">
      <div className="card-head">
        <h3>
          <Cpu size={16} />
          Harici Ortam Sensör Kapsaması
        </h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span
            className={`pill ${
              allCornersFilled
                ? "ok"
                : coverage.has_minimum_external
                  ? "warn"
                  : "danger"
            }`}
          >
            {allCornersFilled
              ? "4/4 Köşe (Önerilen)"
              : coverage.has_minimum_external
                ? cornerCount > 0
                  ? `${cornerCount}/4 Köşe (Min. Sağlandı)`
                  : `${coverage.external_device_count} Sensör (Köşe Atanmamış)`
                : "0/1 Harici (Eksik)"}
          </span>
          {onOpenDevices && (
            <button className="btn btn-sm" onClick={onOpenDevices}>
              Sensörleri Yönet
            </button>
          )}
        </div>
      </div>

      {!coverage.has_minimum_external && (
        <div className="alert-banner danger" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <ShieldAlert size={18} style={{ color: "var(--accent-red)", flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong style={{ fontSize: 13 }}>Minimum 1 Harici Ortam Sensörü Gerekli</strong>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
                Nemlendirici/aktüatör (örn. Dreo) dahili sensörleri buhar çıkışına yakın olduğu için yanıltıcıdır ve
                VPD/iklim referansı olarak kullanılmaz. Tek cihaz (Combo) veya ayrı T + RH + CO₂ sensörleri bağlayın.
              </p>
            </div>
          </div>
        </div>
      )}

      {coverage.ignored_actuator_sources.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 12px",
            borderRadius: 8,
            background: "rgba(245, 158, 11, 0.08)",
            border: "1px solid rgba(245, 158, 11, 0.28)",
            fontSize: 12,
            color: "var(--text-secondary)",
            marginBottom: 14,
          }}
        >
          <AlertTriangle size={14} style={{ color: "var(--accent-amber)", flexShrink: 0 }} />
          <span>
            <strong style={{ color: "var(--text-primary)" }}>Referans Dışı:</strong>{" "}
            {coverage.ignored_actuator_sources.join(" · ")}
          </span>
        </div>
      )}

      <div className="corner-grid">
        {coverage.corners.map((c) => {
          const isValid = c.quality === "valid";
          return (
            <div key={c.corner} className={`corner-box ${isValid ? "active" : "empty"}`}>
              <div className="corner-head">
                <span>{c.cornerLabel}</span>
                {isValid ? (
                  <CheckCircle2 size={14} style={{ color: "var(--accent-green)" }} />
                ) : (
                  <span style={{ fontSize: 10.5, color: "var(--accent-amber)" }}>Boş Köşe</span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {c.deviceName} {isValid ? `· ${c.connectionType}` : ""}
              </div>
              {isValid ? (
                <div className="corner-readings tabular">
                  <span>{c.temperature !== null ? `${c.temperature}°C` : "—"}</span>
                  <span style={{ color: "var(--accent-cyan)" }}>
                    {c.humidity !== null ? `%${c.humidity}` : "—"}
                  </span>
                  <span style={{ color: c.co2 !== null ? "var(--accent-green)" : "var(--text-muted)" }}>
                    {c.co2 !== null ? `${c.co2} ppm` : "CO₂ yok"}
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                  Önerilen: Sıcaklık + Nem + CO₂
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: "1px solid var(--border-subtle)",
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
          fontSize: 12,
          color: "var(--text-secondary)",
        }}
      >
        <span>
          Kapsama: T ({tempCount}/4) · Nem ({rhCount}/4) · CO₂ ({co2Count}/4)
        </span>
        {deltaT !== null && deltaRh !== null && (
          <span className="tabular">
            Köşe Sapması: ΔT <strong>{deltaT}°C</strong> · ΔNem <strong>%{deltaRh}</strong>
          </span>
        )}
      </div>
    </div>
  );
}
