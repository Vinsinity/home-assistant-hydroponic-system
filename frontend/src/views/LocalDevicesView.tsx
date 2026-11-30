import { useState } from "react";
import { Cpu, Plus, RefreshCw, Sliders, Trash2 } from "lucide-react";
import type { GrowOsState, I2CDeviceItem } from "../types";

interface Props {
  data: GrowOsState;
  onDiscoverI2C: () => Promise<void> | void;
  onEnrollI2C: (candidateId: string, driver: string) => Promise<void> | void;
  onRemoveI2C: (address: number) => Promise<void> | void;
  onCalibrateI2C: (address: number) => Promise<void> | void;
}

function classifyI2C(dev: I2CDeviceItem): { category: string; brand: string } {
  const d = `${dev.driver} ${dev.model}`.toLowerCase();

  let brand = "Diğer · I²C";
  if (d.includes("atlas") || d.includes("ezo")) brand = "Atlas Scientific · I²C";
  else if (d.includes("waveshare")) brand = "WaveShare · I²C";
  else if (d.includes("scd4") || d.includes("sht")) brand = "Sensirion · I²C";

  let category = "Diğer Modüller";
  if (d.includes("waveshare") || d.includes("motor") || d.includes("pmp")) {
    category = "Dozaj Pompaları & Motor Kartları";
  } else if (d.includes("scd4") || d.includes("sht")) {
    category = "Ortam Sensörleri";
  } else if (d.includes("ph") || d.includes("ec") || d.includes("do") || d.includes("rtd") || d.includes("ezo")) {
    category = "Su Probları";
  }

  return { category, brand };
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

  const categoryOrder = ["Su Probları", "Dozaj Pompaları & Motor Kartları", "Ortam Sensörleri", "Diğer Modüller"];
  const brandOrder = ["Atlas Scientific · I²C", "WaveShare · I²C", "Sensirion · I²C", "Diğer · I²C"];

  const byCategory = new Map<string, Map<string, I2CDeviceItem[]>>();
  for (const dev of enrolled) {
    const { category, brand } = classifyI2C(dev);
    if (!byCategory.has(category)) byCategory.set(category, new Map());
    const brandMap = byCategory.get(category)!;
    brandMap.set(brand, [...(brandMap.get(brand) || []), dev]);
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>
              <Cpu size={16} />
              Ekli Yerel Cihazlar ({enrolled.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
              Cihaz türü ve markaya göre gruplanmış I²C / yerel donanımlar.
            </p>
          </div>
          <button
            className="btn btn-sm btn-primary"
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
            <RefreshCw size={12} className={scanning ? "spin" : ""} />
            {scanning ? "Taranıyor..." : "I²C Veri Yolunu Tara"}
          </button>
        </div>
      </div>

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

      {enrolled.length === 0 ? (
        <div className="card">
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Henüz sistemde ekli yerel cihaz yok. Yukarıdan "I²C Veri Yolunu Tara" butonuna basarak bağlı cihazları bulun.
          </p>
        </div>
      ) : (
        [
          ...categoryOrder.filter((c) => byCategory.has(c)),
          ...Array.from(byCategory.keys()).filter((c) => !categoryOrder.includes(c)),
        ].map((cat) => {
          const brandMap = byCategory.get(cat)!;
          const total = Array.from(brandMap.values()).reduce((sum, arr) => sum + arr.length, 0);
          const orderedBrands = [
            ...brandOrder.filter((b) => brandMap.has(b)),
            ...Array.from(brandMap.keys()).filter((b) => !brandOrder.includes(b)),
          ];
          return (
            <div key={cat} className="card" style={{ display: "grid", gap: 14 }}>
              <div className="card-head" style={{ marginBottom: 0 }}>
                <h3 style={{ fontSize: 14 }}>
                  {cat} <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>({total})</span>
                </h3>
              </div>
              {orderedBrands.map((brand) => (
                <div key={brand} style={{ display: "grid", gap: 6 }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      color: "var(--text-muted)",
                      paddingLeft: 2,
                    }}
                  >
                    {brand} ({brandMap.get(brand)!.length})
                  </div>
                  {brandMap.get(brand)!.map((dev) => (
                    <div
                      key={dev.id}
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                        padding: "10px 12px",
                        borderRadius: 10,
                        background: "rgba(255,255,255,0.025)",
                        border: "1px solid rgba(255,255,255,0.06)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 200 }}>
                        <span
                          title={dev.online ? "Çevrimiçi" : "Çevrimdışı"}
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            flexShrink: 0,
                            background: dev.online ? "#34d399" : "#fbbf24",
                            boxShadow: dev.online ? "0 0 8px rgba(52,211,153,0.6)" : "none",
                          }}
                        />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{dev.model}</div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {dev.hexAddress} · {dev.driver || "—"}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span className={`pill ${dev.online ? "ok" : "warn"}`} style={{ fontSize: 11.5 }}>
                          {dev.online ? "Çevrimiçi" : "Çevrimdışı"}
                        </span>
                        <button className="btn btn-sm" onClick={() => onCalibrateI2C(dev.address)}>
                          <Sliders size={12} /> Kalibre Et
                        </button>
                        <button
                          className="btn btn-sm"
                          style={{ color: "var(--accent-red)" }}
                          title="Kaldır"
                          onClick={() => onRemoveI2C(dev.address)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          );
        })
      )}
    </div>
  );
}
