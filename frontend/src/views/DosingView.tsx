import { useState } from "react";
import { AlertTriangle, FlaskConical, Play, ShieldAlert, Sliders } from "lucide-react";
import { DosingPump, GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onDosePump: (pump: DosingPump, ml: number) => Promise<void> | void;
  onAssignPumpFluid: (pump: DosingPump, fluidId: string) => Promise<void> | void;
  onStartCalibration: (pump: DosingPump, seconds: number, speed: number) => Promise<string | null>;
  onCompleteCalibration: (runToken: string, measuredMl: number) => Promise<void> | void;
}

export function DosingView({
  data,
  onDosePump,
  onAssignPumpFluid,
  onStartCalibration,
  onCompleteCalibration,
}: Props) {
  const [calPump, setCalPump] = useState<DosingPump | null>(null);
  const [c1, setC1] = useState(false);
  const [c2, setC2] = useState(false);
  const [c3, setC3] = useState(false);
  const [calSeconds, setCalSeconds] = useState("10");
  const [calSpeed, setCalSpeed] = useState("80");
  const [calToken, setCalToken] = useState<string | null>(null);
  const [calBusy, setCalBusy] = useState(false);
  const [measuredMl, setMeasuredMl] = useState("10.0");

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {(data.estopActive || !data.coverage.has_minimum_external) && (
        <div
          className="card"
          style={{
            borderColor: data.estopActive ? "rgba(239, 68, 68, 0.45)" : "rgba(245, 158, 11, 0.4)",
            background: data.estopActive ? "rgba(239, 68, 68, 0.08)" : "rgba(245, 158, 11, 0.07)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {data.estopActive ? (
              <ShieldAlert size={18} style={{ color: "var(--accent-red)", flexShrink: 0 }} />
            ) : (
              <AlertTriangle size={18} style={{ color: "var(--accent-amber)", flexShrink: 0 }} />
            )}
            <div style={{ fontSize: 13 }}>
              {data.estopActive
                ? "E-STOP aktif! Tüm dozaj pompaları ve manuel test komutları güvenlik amacıyla kilitlendi."
                : "Harici ortam sensörü doğrulaması eksik. Otomatik dozaj güvenliği için en az 1 harici sensör bağlı olmalıdır."}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h3>
            <FlaskConical size={16} />
            Atlas EZO-PMP / Motor HAT Dozaj Kanalları
          </h3>
          <span className="pill">15 dk karışım kilidi</span>
        </div>
        {data.pumps.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Kayıtlı dozaj pompası veya Motor HAT kanalı bulunamadı. Yerel Cihazlar sekmesinden pompa ekleyebilirsiniz.
          </p>
        ) : (
          data.pumps.map((p) => {
            const pct = Math.min(100, Math.round((p.dailyUsedMl / Math.max(1, p.dailyLimitMl)) * 100));
            return (
              <div key={p.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 13.5 }}>{p.nutrientName}</strong>
                      <span className={`pill ${p.online === false ? "warn" : "ok"}`} style={{ fontSize: 10 }}>
                        {p.online === false ? "Çevrimdışı" : "Aktif"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {p.name} · Günlük: {p.dailyUsedMl} / {p.dailyLimitMl} mL ·{" "}
                      {p.flowMlS ? `${p.flowMlS.toFixed(2)} mL/sn` : "Kalibrasyon Gerekli"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <select
                      className="input"
                      style={{ fontSize: 12, padding: "5px 8px", minWidth: 185, maxWidth: 230 }}
                      value={p.fluidId || "unassigned"}
                      onChange={(e) => void onAssignPumpFluid(p, e.target.value)}
                      title="Bu motor kanalına bağlı sıvıyı/besini seçin"
                    >
                      <option value="unassigned">Atanmamış</option>
                      <option value="ph_up">pH Up</option>
                      <option value="ph_down">pH Down</option>
                      {(data.inventoryFluids || []).map((fl) => (
                        <option key={fl.id} value={fl.id}>
                          {fl.name}{fl.phase ? ` (${fl.phase})` : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn btn-sm"
                      onClick={() => void onDosePump(p, 2)}
                      disabled={p.online === false || p.dailyUsedMl + 2 > p.dailyLimitMl || data.estopActive}
                      title={p.online === false ? "Cihaz çevrimdışı" : p.address !== undefined ? "2 sn güvenli pompa testi" : "Güvenli 2 mL test dozu uygula"}
                    >
                      <Play size={11} /> {p.address !== undefined ? "Test (2 sn)" : "+2 mL"}
                    </button>
                    <button
                      className="btn btn-sm"
                      disabled={p.online === false}
                      onClick={() => {
                        setCalPump(p);
                        setC1(false);
                        setC2(false);
                        setC3(false);
                        setCalToken(null);
                        setCalSeconds("10");
                        setCalSpeed("80");
                        setMeasuredMl("10.0");
                      }}
                    >
                      <Sliders size={12} /> Kalibre Et
                    </button>
                  </div>
                </div>
                <div className="band-bar" style={{ marginTop: 8 }}>
                  <div className="band-zone" style={{ left: 0, width: `${pct}%`, background: "var(--accent-cyan)" }} />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pump Calibration Modal */}
      <ActionModal
        open={calPump !== null}
        title={calPump ? `Pompa Kalibrasyonu · ${calPump.nutrientName}` : "Kalibrasyon"}
        subtitle="Fiziksel dozaj güvenliği için 3 ön koşulun da işaretlenmesi zorunludur."
        onClose={() => setCalPump(null)}
      >
        <div style={{ display: "grid", gap: 10, fontSize: 13 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={c1} onChange={(e) => setC1(e.target.checked)} />
            Hortumda yalnızca temiz su var (besin şişesi bağlı değil)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={c2} onChange={(e) => setC2(e.target.checked)} />
            Hortum havasız ve sıvı ile tamamen dolu (primed)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={c3} onChange={(e) => setC3(e.target.checked)} />
            Çıkış ucu ayrı bir dereceli ölçüm kabına yönlendirildi
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 4 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Çalıştırma Süresi (sn)
              <input className="input" type="number" min={2} max={30} value={calSeconds} onChange={(e) => setCalSeconds(e.target.value)} disabled={Boolean(calToken)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Motor Hızı (%)
              <input className="input" type="number" min={20} max={100} value={calSpeed} onChange={(e) => setCalSpeed(e.target.value)} disabled={Boolean(calToken)} />
            </label>
          </div>
          {calToken && (
            <label style={{ display: "grid", gap: 5, fontSize: 12, marginTop: 4 }}>
              Ölçülen Gerçek Hacim (mL)
              <input className="input" value={measuredMl} onChange={(e) => setMeasuredMl(e.target.value)} />
            </label>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setCalPump(null)}>İptal</button>
          {!calToken ? (
            <button
              className="btn btn-primary"
              disabled={!(c1 && c2 && c3) || calBusy}
              onClick={async () => {
                if (!calPump) return;
                setCalBusy(true);
                try {
                  const tok = await onStartCalibration(calPump, Number(calSeconds) || 10, Number(calSpeed) || 80);
                  if (tok) setCalToken(tok);
                } finally {
                  setCalBusy(false);
                }
              }}
            >
              {calBusy ? "Pompa Çalışıyor..." : "1. Pompayı Çalıştır (Ölçüm)"}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={calBusy}
              onClick={async () => {
                setCalBusy(true);
                try {
                  await onCompleteCalibration(calToken, Number(measuredMl) || 10);
                  setCalPump(null);
                } finally {
                  setCalBusy(false);
                }
              }}
            >
              2. Kalibrasyonu Kaydet
            </button>
          )}
        </div>
      </ActionModal>
    </div>
  );
}
