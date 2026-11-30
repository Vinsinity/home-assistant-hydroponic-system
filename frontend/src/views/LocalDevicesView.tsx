import { useState } from "react";
import { Cpu, Plus, RefreshCw, Sliders, Trash2 } from "lucide-react";
import type { GrowOsState } from "../types";

interface Props {
  data: GrowOsState;
  onDiscoverI2C: () => Promise<void> | void;
  onEnrollI2C: (candidateId: string, driver: string) => Promise<void> | void;
  onRemoveI2C: (address: number) => Promise<void> | void;
  onCalibrateI2C: (address: number) => Promise<void> | void;
}

export function LocalDevicesView({
  data,
  onDiscoverI2C,
  onEnrollI2C,
  onRemoveI2C,
  onCalibrateI2C,
}: Props) {
  const [scanning, setScanning] = useState(false);
  const [driverDrafts, setDriverDrafts] = useState<Record<string, string>>({});

  const enrolled = data.i2cDevices.filter((d) => d.status === "enrolled");
  const candidates = data.i2cDevices.filter((d) => d.status === "candidate");

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>
              <Cpu size={16} />
              Yerel I²C Cihazları ({enrolled.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
              Raspberry Pi I²C veri yoluna doğrudan bağlı Atlas EZO probları, dozaj pompaları ve yerel ortam sensörlerini yönetin.
            </p>
          </div>
          <button
            className="btn btn-primary"
            disabled={scanning}
            onClick={async () => {
              setScanning(true);
              try {
                await onDiscoverI2C();
              } finally {
                setScanning(false);
              }
            }}
          >
            <RefreshCw size={13} className={scanning ? "spin" : ""} />
            {scanning ? "I²C Taranıyor..." : "I²C Veri Yolunu Tara"}
          </button>
        </div>
      </div>

      {enrolled.length === 0 ? (
        <div className="card">
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Henüz sistemde ekli yerel I²C cihazı yok. Yukarıdan "I²C Veri Yolunu Tara" butonuna basarak bağlı cihazları bulun.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", paddingLeft: 2 }}>
            Sistemde Ekli Cihazlar ({enrolled.length})
          </div>
          <div className="grid-equal-2">
            {enrolled.map((dev) => (
              <div key={dev.id} className="card" style={{ display: "grid", gap: 10 }}>
                <div className="card-head" style={{ marginBottom: 0 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{dev.model}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      Adres: {dev.hexAddress} · Sürücü: {dev.driver || "—"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className="pill ok">Sistemde Ekli</span>
                    <span className={`pill ${dev.online ? "ok" : "warn"}`}>
                      {dev.online ? "Çevrimiçi" : "Çevrimdışı"}
                    </span>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button className="btn btn-sm" onClick={() => onCalibrateI2C(dev.address)}>
                    <Sliders size={12} /> Kalibre Et
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ color: "var(--accent-red)" }}
                    onClick={() => onRemoveI2C(dev.address)}
                  >
                    <Trash2 size={12} /> Kaldır
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {candidates.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>Yeni Keşfedilen Adaylar · Henüz Eklenmedi ({candidates.length})</h3>
          </div>
          {candidates.map((cand) => {
            const selectedDriver = driverDrafts[cand.id] ?? (cand.driver || "atlas_ph");
            return (
              <div key={cand.id} className="list-row">
                <div>
                  <strong style={{ fontSize: 13 }}>{cand.model}</strong>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    Adres: {cand.hexAddress} {cand.driver ? `· Önerilen: ${cand.driver}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select
                    className="input"
                    style={{ width: 195, padding: "5px 8px", fontSize: 12 }}
                    value={selectedDriver}
                    onChange={(e) => setDriverDrafts({ ...driverDrafts, [cand.id]: e.target.value })}
                  >
                    <option value="atlas_ph">Atlas EZO pH</option>
                    <option value="atlas_ec">Atlas EZO EC</option>
                    <option value="atlas_do">Atlas EZO DO</option>
                    <option value="atlas_rtd">Atlas EZO RTD (Sıcaklık)</option>
                    <option value="atlas_pmp">Atlas EZO-PMP (Pompa)</option>
                    <option value="waveshare_motor_hat">WaveShare Motor HAT</option>
                    <option value="scd41">Sensirion SCD41 (CO₂)</option>
                    <option value="sht31">Sensirion SHT31 / SHT40</option>
                  </select>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => onEnrollI2C(cand.id, selectedDriver)}
                  >
                    <Plus size={12} /> Sisteme Ekle
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
