import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Droplets,
  FileText,
  FlaskConical,
  Power,
  Sun,
  Moon,
  Wrench,
} from "lucide-react";
import type { GrowOsState, NavSection } from "../types";
import { CornerCoverageCard } from "../components/CornerCoverageCard";
import { InlineMetricChart, useChartsWebSocket } from "../components/InlineMetricChart";
import { CameraGridCard } from "../components/CameraGridCard";

interface Props {
  data: GrowOsState;
  token: string;
  onNavigate: (sec: NavSection) => void;
  onToggleSwitch: (id: string) => void;
  onQuickNote: () => void;
}

export function CockpitView({ data, token, onNavigate, onToggleSwitch, onQuickNote }: Props) {
  const [cockpitTab, setCockpitTab] = useState<"tracking" | "cameras" | "dosing">("tracking");
  const chartsMap = useChartsWebSocket(token);
  const progressPct = data.totalDays > 0 ? Math.min(100, Math.round((data.dayNumber / data.totalDays) * 100)) : 0;

  const validCornerCount = data.coverage.corners.filter((c) => c.quality === "valid").length;
  const readinessChecks = [
    {
      label: "Harici Ortam Sensörü (Min 1 · Önerilen 4 Köşe T+RH+CO₂)",
      ok: data.coverage.has_minimum_external,
      detail: validCornerCount >= 4
        ? "4/4 köşe aktif"
        : data.coverage.has_minimum_external
          ? validCornerCount > 0
            ? `${validCornerCount}/4 köşe bağlı`
            : `${data.coverage.external_device_count} harici sensör (köşe atanmamış)`
          : "Eksik (Dreo dahili nemi referans alınmaz)",
      action: () => onNavigate("monitoring"),
    },
    {
      label: "Aktif Yetiştirme Döngüsü & Aşama Profili",
      ok: data.hasActiveCycle && data.metrics.some((m) => m.target_min !== null),
      detail: !data.hasActiveCycle
        ? "Aktif döngü başlatılmamış"
        : data.metrics.some((m) => m.target_min !== null)
          ? `${data.cycleName} · ${data.dayNumber}. Gün`
          : `${data.cycleName} (${data.dayNumber}. Gün) — Hedef profili atanmamış`,
      action: () => onNavigate("grow"),
    },
    {
      label: "Dozaj Pompaları (EZO-PMP / Motor HAT)",
      ok: data.pumps.length > 0,
      detail: data.pumps.length > 0 ? `${data.pumps.length} pompa bağlı` : "Kayıtlı dozaj pompası yok",
      action: () => onNavigate("automation"),
    },
    {
      label: "Kabin İçi Canlı Kamera (ONVIF / RTSP)",
      ok: data.cameras.length > 0,
      detail: data.cameras.length > 0 ? `${data.cameras.length} kamera bağlı` : "Kamera bağlı değil",
      action: () => onNavigate("monitoring"),
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Active Alarms */}
      {data.alarms.map((alarm) => (
        <div key={alarm.id} className={`alert-banner ${alarm.severity === "critical" ? "danger" : ""}`}>
          <div style={{ display: "flex", gap: 12 }}>
            <AlertTriangle
              size={18}
              style={{
                color: alarm.severity === "critical" ? "var(--accent-red)" : "var(--accent-amber)",
                flexShrink: 0,
                marginTop: 2,
              }}
            />
            <div>
              <strong style={{ fontSize: 13.5 }}>{alarm.title}</strong>
              <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>{alarm.detail}</p>
            </div>
          </div>
          <span className={`pill ${alarm.severity === "critical" ? "danger" : "warn"}`}>{alarm.since}</span>
        </div>
      ))}

      {/* Active Cycle & Quick Actions Bar */}
      <div
        className="card"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          background: "linear-gradient(135deg, rgba(21, 35, 33, 0.95), rgba(16, 24, 27, 0.95))",
          borderColor: "rgba(52, 211, 153, 0.25)",
        }}
      >
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className={`pill ${data.hasActiveCycle ? "ok" : "warn"}`}>
              {data.hasActiveCycle ? `Aktif · ${data.stageLabel}` : data.stageLabel}
            </span>
            <span className="pill info">
              {data.isDay ? <Sun size={12} /> : <Moon size={12} />}
              {data.isDay ? "Gündüz" : "Gece"} · {data.photoperiodText}
            </span>
            <span className="pill">{data.method}</span>
            {data.cycleStartDate && <span className="pill">Başlangıç: {data.cycleStartDate}</span>}
          </div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
            {data.hasActiveCycle ? `${data.cycleName} — ${data.cultivar}` : "Aktif Yetiştirme Döngüsü Yok"}
          </h2>
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12.5, color: "var(--text-secondary)" }}>
            <span className="tabular">
              Gün <strong>{data.dayNumber}</strong> / {data.totalDays} (%{progressPct})
            </span>
            <div
              style={{
                width: 140,
                height: 6,
                borderRadius: 999,
                background: "rgba(255,255,255,0.08)",
                overflow: "hidden",
              }}
            >
              <div style={{ width: `${progressPct}%`, height: "100%", background: "var(--accent-green)" }} />
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={onQuickNote}>
            <FileText size={14} /> Hızlı Not
          </button>
          <button className="btn" onClick={() => onNavigate("grow")}>
            <Droplets size={14} /> Ölçüm Ekle
          </button>
          <button className="btn" onClick={() => onNavigate("automation")}>
            <FlaskConical size={14} /> Dozaj Bütçesi
          </button>
          <button className="btn" onClick={() => onNavigate("grow")}>
            <Camera size={14} /> Fotoğraf
          </button>
        </div>
      </div>

      {/* Categorized Cockpit Tabs */}
      <div className="subtabs" role="tablist" aria-label="Kokpit kategorileri">
        <button
          className={`subtab ${cockpitTab === "tracking" ? "active" : ""}`}
          onClick={() => setCockpitTab("tracking")}
        >
          <Activity size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          Takip &amp; Grafikler
        </button>
        <button
          className={`subtab ${cockpitTab === "cameras" ? "active" : ""}`}
          onClick={() => setCockpitTab("cameras")}
        >
          <Camera size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          Kameralar ({data.cameras.length})
        </button>
        <button
          className={`subtab ${cockpitTab === "dosing" ? "active" : ""}`}
          onClick={() => setCockpitTab("dosing")}
        >
          <FlaskConical size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          Dozaj &amp; Ekipman ({data.pumps.length + data.switches.length})
        </button>
      </div>

      {cockpitTab === "tracking" && (
        <>
          {(() => {
            const WATER_KEYS = new Set(["ph", "ec", "tds", "water_temperature", "dissolved_oxygen", "do"]);
            const waterMetrics = data.metrics.filter((m) => WATER_KEYS.has(m.key));
            const climateMetrics = data.metrics.filter((m) => !WATER_KEYS.has(m.key));
            const renderMetric = (m: (typeof data.metrics)[number]) => {
              const hasBounds = m.target_min !== null && m.target_max !== null;
              let zoneLeft = 25;
              let zoneWidth = 50;
              let markerPos = 50;
              if (hasBounds && m.target_min !== null && m.target_max !== null) {
                const span = Math.max(0.1, m.target_max - m.target_min);
                const domainMin = m.target_min - span * 0.5;
                const domainMax = m.target_max + span * 0.5;
                const total = domainMax - domainMin;
                zoneLeft = ((m.target_min - domainMin) / total) * 100;
                zoneWidth = ((m.target_max - m.target_min) / total) * 100;
                if (m.value !== null) {
                  markerPos = Math.max(4, Math.min(96, ((m.value - domainMin) / total) * 100));
                }
              }

              return (
                <div key={m.key} className={`metric-card ${hasBounds ? `status-${m.status}` : ""}`}>
                  <div className="metric-top">
                    <span>{m.label}</span>
                    <span
                      className={`pill ${
                        m.status === "missing"
                          ? "danger"
                          : !hasBounds
                            ? ""
                            : m.status === "ok"
                              ? "ok"
                              : "warn"
                      }`}
                      style={{ padding: "2px 7px", fontSize: 10.5 }}
                    >
                      {m.status === "missing"
                        ? "Sensör Yok"
                        : !hasBounds
                          ? "Hedef Yok"
                          : m.status === "ok"
                            ? "Hedefte"
                            : "Dikkat"}
                    </span>
                  </div>
                  <div className="metric-value tabular">
                    <strong>{m.value !== null ? m.value : "—"}</strong>
                    <span>{m.unit}</span>
                  </div>
                  {hasBounds ? (
                    <>
                      <div className="band-bar">
                        <div className="band-zone" style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }} />
                        {m.value !== null && <div className="band-marker" style={{ left: `${markerPos}%` }} />}
                      </div>
                      <div className="metric-foot tabular">
                        <span>Min {m.target_min}</span>
                        <span>Hedef {m.target_ideal ?? "—"}</span>
                        <span>Maks {m.target_max}</span>
                      </div>
                    </>
                  ) : (
                    <div className="metric-foot">
                      <span>{m.computed ? "Ortalama Sıcaklık + Nem" : "Canlı telemetri"}</span>
                    </div>
                  )}
                  <InlineMetricChart
                    metricKey={m.key}
                    sensorChannels={data.sensorChannels}
                    chartsMap={chartsMap}
                  />
                </div>
              );
            };
            return (
              <div style={{ display: "grid", gap: 16 }}>
                <div className="card">
                  <div className="card-head">
                    <h3>
                      <Droplets size={15} /> Su &amp; Rezervuar
                    </h3>
                    <span className="pill">{waterMetrics.length} Metrik</span>
                  </div>
                  <div className="grid-metrics">{waterMetrics.map(renderMetric)}</div>
                </div>
                <div className="card">
                  <div className="card-head">
                    <h3>
                      <Activity size={15} /> Kabin İklimi
                    </h3>
                    <span className="pill">{climateMetrics.length} Metrik</span>
                  </div>
                  <div className="grid-metrics">{climateMetrics.map(renderMetric)}</div>
                </div>
              </div>
            );
          })()}

          {/* Corner Coverage */}
          <CornerCoverageCard coverage={data.coverage} onOpenDevices={() => onNavigate("iot")} />
        </>
      )}

      {/* Live Cameras */}
      {cockpitTab === "cameras" && (
        <CameraGridCard cameras={data.cameras} token={token} onOpenNetworkDiscover={() => onNavigate("iot")} />
      )}

      {/* Dosing, Switches & Readiness */}
      {cockpitTab === "dosing" && (
        <>

      {/* Cabin Readiness & Missing Items */}
      <div className="card">
        <div className="card-head">
          <h3>
            <Wrench size={16} />
            Kabin İçi Hazırlık &amp; Eksiklik Kontrolü
          </h3>
          <span className={`pill ${readinessChecks.every((c) => c.ok) ? "ok" : "warn"}`}>
            {readinessChecks.filter((c) => c.ok).length} / {readinessChecks.length} Hazır
          </span>
        </div>
        {readinessChecks.map((item) => (
          <div key={item.label} className="list-row">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {item.ok ? (
                <CheckCircle2 size={16} style={{ color: "var(--accent-green)", flexShrink: 0 }} />
              ) : (
                <AlertTriangle size={16} style={{ color: "var(--accent-amber)", flexShrink: 0 }} />
              )}
              <div>
                <strong style={{ fontSize: 13 }}>{item.label}</strong>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{item.detail}</div>
              </div>
            </div>
            <button className="btn btn-sm" onClick={item.action}>
              {item.ok ? "Görüntüle" : "Tamamla"}
            </button>
          </div>
        ))}
      </div>

      {/* Bottom Row: Switches & Dosing Budget */}
      <div className="grid-equal-2">
        <div className="card">
          <div className="card-head">
            <h3>
              <Power size={16} />
              Aktif Ekipman & Anahtarlar
            </h3>
            <button className="btn btn-sm" onClick={() => onNavigate("automation")}>
              Kuralları Yönet
            </button>
          </div>
          {data.switches.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Bağlı anahtar cihazı bulunmuyor.</p>
          ) : (
            data.switches.map((sw) => (
              <div key={sw.id} className="list-row">
                <div>
                  <strong style={{ fontSize: 13.5 }}>{sw.name}</strong>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {sw.adapter} · {sw.role}
                    {sw.level !== undefined ? ` · %${sw.level}` : ""}
                    {sw.powerWatts !== undefined ? ` · ${sw.powerWatts} W` : ""}
                  </div>
                </div>
                <button
                  className={`btn btn-sm ${sw.state ? "btn-primary" : ""}`}
                  onClick={() => onToggleSwitch(sw.id)}
                >
                  {sw.state ? "Açık" : "Kapalı"}
                </button>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <h3>
              <AlertOctagon size={16} />
              Günlük Dozaj Bütçesi & Güvenlik
            </h3>
            <span className={`pill ${data.engineEnabled ? "ok" : "warn"}`}>
              {data.engineEnabled ? "Bütçe Aktif" : "Kilitli"}
            </span>
          </div>
          {data.pumps.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Kayıtlı dozaj pompası yok.</p>
          ) : (
            data.pumps.map((p) => {
              const pct = Math.min(100, Math.round((p.dailyUsedMl / Math.max(1, p.dailyLimitMl)) * 100));
              return (
                <div key={p.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <strong>{p.nutrientName}</strong>
                    <span className="tabular" style={{ color: "var(--text-secondary)" }}>
                      {p.dailyUsedMl} / {p.dailyLimitMl} mL
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", margin: "2px 0 6px" }}>{p.name}</div>
                  <div className="band-bar">
                    <div className="band-zone" style={{ left: 0, width: `${pct}%`, background: "var(--accent-cyan)" }} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
