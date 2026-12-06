import { useState } from "react";
import { Download, Settings } from "lucide-react";
import type { GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onOpenOnboarding: () => void;
  onUpdateArea: (name: string, dimensions: string, method: string) => void;
  onExportBackup: () => void;
}

export function AreaSettingsView({
  data,
  onOpenOnboarding,
  onUpdateArea,
  onExportBackup,
}: Props) {
  const [areaEditOpen, setAreaEditOpen] = useState(false);
  const [aName, setAName] = useState(data.areaName);
  const [aDim, setADim] = useState(data.dimensions);
  const [aMethod, setAMethod] = useState(data.method);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <h3>
            <Settings size={16} style={{ color: "var(--accent-green)" }} />
            Alan Konfigürasyonu &amp; Sistem Yedekleme
          </h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="btn btn-sm"
              onClick={() => {
                setAName(data.areaName);
                setADim(data.dimensions);
                setAMethod(data.method);
                setAreaEditOpen(true);
              }}
            >
              Alanı Düzenle
            </button>
            <button className="btn btn-sm" onClick={onExportBackup}>
              <Download size={12} /> JSON Yedek İndir
            </button>
            <button className="btn btn-sm btn-primary" onClick={onOpenOnboarding}>
              Kurulum Sihirbazı
            </button>
          </div>
        </div>
        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Yetiştirme Alanı</span>
          <strong>{data.areaName} ({data.dimensions})</strong>
        </div>
        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Sistem &amp; Yöntem</span>
          <strong>{data.method}</strong>
        </div>
        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Ortam Sensörü Politikası</span>
          <strong>Min. 1 Harici · Önerilen 4 Köşe (T + RH + CO₂)</strong>
        </div>
      </div>

      <ActionModal open={areaEditOpen} title="Yetiştirme Alanını Düzenle" onClose={() => setAreaEditOpen(false)}>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Alan Adı
          <input className="input" value={aName} onChange={(e) => setAName(e.target.value)} />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Boyutlar
          <input className="input" value={aDim} onChange={(e) => setADim(e.target.value)} />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Yöntem &amp; Hacim
          <input className="input" value={aMethod} onChange={(e) => setAMethod(e.target.value)} />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setAreaEditOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onUpdateArea(aName.trim() || data.areaName, aDim.trim() || data.dimensions, aMethod.trim() || data.method);
              setAreaEditOpen(false);
            }}
          >
            Kaydet
          </button>
        </div>
      </ActionModal>
    </div>
  );
}
