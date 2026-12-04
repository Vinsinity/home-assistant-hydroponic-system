import { useEffect, useState } from "react";
import { Check, Cpu, Leaf, MapPin, X } from "lucide-react";
import type { GrowOsState } from "../types";

interface Props {
  open: boolean;
  data: GrowOsState;
  onClose: () => void;
  onSaveArea: (areaName: string) => void;
  onOpenDevices: () => void;
  onComplete: () => void;
}

export function OnboardingModal({ open, data, onClose, onSaveArea, onOpenDevices, onComplete }: Props) {
  const [step, setStep] = useState(1);
  const [areaName, setAreaName] = useState(data.areaName || "GrowRoom");
  const [method, setMethod] = useState(data.method || "RDWC · 125 L");
  const [cornerMode, setCornerMode] = useState<"4-corner" | "1-external">("4-corner");

  useEffect(() => {
    if (open) {
      setAreaName(data.areaName || "GrowRoom");
      setMethod(data.method || "RDWC · 125 L");
      setStep(1);
    }
  }, [open, data.areaName, data.method]);

  if (!open) return null;

  const validCornerCount = data.coverage.corners.filter((c) => c.quality === "valid").length;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(5, 8, 9, 0.78)",
        backdropFilter: "blur(6px)",
        display: "grid",
        placeItems: "center",
        padding: 20,
      }}
    >
      <div className="auth-card" style={{ width: "min(560px, 100%)", gap: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="pill info">3 Adımlı Kurulum Sihirbazı · Adım {step}/3</span>
          <button className="btn btn-sm" onClick={onClose} aria-label="Kapat">
            <X size={14} />
          </button>
        </div>

        {step === 1 && (
          <div style={{ display: "grid", gap: 14 }}>
            <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <MapPin size={18} style={{ color: "var(--accent-green)" }} />
              1. Yetiştirme Alanını Tanımla
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              Tek fiziksel çadır veya oda tanımı yapın; tüm sensörler ve otomasyon kuralları bu alana bağlanır.
            </p>
            <label style={{ display: "grid", gap: 6, fontSize: 12.5 }}>
              Alan Adı
              <input className="input" value={areaName} onChange={(e) => setAreaName(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 12.5 }}>
              Yetiştirme Yöntemi &amp; Hacim
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                {![
                  "RDWC · 125 L",
                  "RDWC · 120 L",
                  "DWC · 60 L",
                  "Coco Coir · Damla Sulama",
                  "Toprak · Organik",
                ].includes(method) && <option value={method}>{method}</option>}
                <option>RDWC · 125 L</option>
                <option>RDWC · 120 L</option>
                <option>DWC · 60 L</option>
                <option>Coco Coir · Damla Sulama</option>
                <option>Toprak · Organik</option>
              </select>
            </label>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Mevcut boyut: <strong>{data.dimensions}</strong> · Kayıtlı köşe sensörü: <strong>{validCornerCount}/4</strong>
            </div>
          </div>
        )}

        {step === 2 && (
          <div style={{ display: "grid", gap: 14 }}>
            <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <Cpu size={18} style={{ color: "var(--accent-cyan)" }} />
              2. Harici Ortam Sensörlerini Bağla
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              Dreo gibi aktüatörlerin dahili nem sensörü yanıltıcıdır. Sistem{" "}
              <strong>minimum 1</strong>, önerilen <strong>4 köşe</strong> harici Sıcaklık + Nem + CO₂ sensörü
              gerektirir (tek combo cihaz veya ayrı sensörler).
            </p>
            <div style={{ display: "grid", gap: 10 }}>
              <button
                type="button"
                className={`corner-box ${cornerMode === "4-corner" ? "active" : ""}`}
                style={{ textAlign: "left" }}
                onClick={() => setCornerMode("4-corner")}
              >
                <div className="corner-head">
                  <span>4 Köşe Tam Kapsama (Önerilen)</span>
                  {cornerMode === "4-corner" && <Check size={15} style={{ color: "var(--accent-green)" }} />}
                </div>
                <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  KB, KD, GB, GD köşelerinde Sıcaklık + Nem + CO₂ ölçümü ve mikro-iklim ΔT/ΔRH analizi.
                </span>
              </button>
              <button
                type="button"
                className={`corner-box ${cornerMode === "1-external" ? "active" : ""}`}
                style={{ textAlign: "left" }}
                onClick={() => setCornerMode("1-external")}
              >
                <div className="corner-head">
                  <span>1 Harici Sensör (Minimum Zorunlu)</span>
                  {cornerMode === "1-external" && <Check size={15} style={{ color: "var(--accent-green)" }} />}
                </div>
                <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  Otonom VPD ve nem kontrolünü güvenli şekilde açmak için gereken en az 1 harici sensör.
                </span>
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div style={{ display: "grid", gap: 14 }}>
            <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <Leaf size={18} style={{ color: "var(--accent-green)" }} />
              3. Sistem Hazırlığı &amp; Döngü Özeti
            </h2>
            <div className="list-row">
              <span style={{ color: "var(--text-secondary)" }}>Alan</span>
              <strong>{areaName} · {method}</strong>
            </div>
            <div className="list-row">
              <span style={{ color: "var(--text-secondary)" }}>Harici Ortam Sensörü</span>
              <strong>{validCornerCount}/4 köşe aktif</strong>
            </div>
            <div className="list-row">
              <span style={{ color: "var(--text-secondary)" }}>Aktif Döngü</span>
              <strong>{data.hasActiveCycle ? data.cycleName : "Henüz başlatılmadı (Yetiştirme → Döngü Başlat)"}</strong>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenDevices();
                }}
              >
                IoT Sensörlerini Yönet
              </button>
              <span className="pill ok">Otomasyon güvenlik kilitleri aktif</span>
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
          <button className="btn" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>
            Geri
          </button>
          {step < 3 ? (
            <button className="btn btn-primary" onClick={() => setStep((s) => s + 1)}>
              Devam Et
            </button>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => {
                if (areaName.trim() && areaName.trim() !== data.areaName) {
                  onSaveArea(areaName.trim());
                }
                onComplete();
                onClose();
              }}
            >
              Kurulumu Tamamla
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
