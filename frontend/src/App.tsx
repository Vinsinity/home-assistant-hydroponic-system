import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertOctagon,
  BookOpen,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Gauge,
  Leaf,
  Loader2,
  Lock,
  Menu,
  Sliders,
  Sparkles,
  Wifi,
} from "lucide-react";
import {
  apiGet,
  apiPost,
  clearStoredToken,
  getStoredToken,
  mapBackendToOsState,
  setStoredToken,
} from "./api/client";
import type { CornerSlot, GrowOsState, NavSection } from "./types";
import { CockpitView } from "./views/CockpitView";
import { GrowView } from "./views/GrowView";
import { AutomationView } from "./views/AutomationView";
import { MonitoringView } from "./views/MonitoringView";
import { LocalDevicesView } from "./views/LocalDevicesView";
import { IoTDevicesView } from "./views/IoTDevicesView";
import { LibraryView } from "./views/LibraryView";
import { OnboardingModal } from "./components/OnboardingModal";

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Gauge }> = [
  { id: "cockpit", label: "Kokpit", icon: Gauge },
  { id: "grow", label: "Yetiştirme", icon: BookOpen },
  { id: "automation", label: "Otomasyon & Dozaj", icon: FlaskConical },
  { id: "monitoring", label: "İzleme", icon: Activity },
  { id: "local", label: "Yerel Cihazlar", icon: Cpu },
  { id: "iot", label: "IoT Cihazları", icon: Wifi },
  { id: "library", label: "Kütüphane & Ayarlar", icon: Sliders },
];

const INITIAL_EMPTY_STATE: GrowOsState = {
  areaName: "GrowAsist",
  dimensions: "Yükleniyor...",
  method: "Standalone",
  hasActiveCycle: false,
  cycleName: "Yükleniyor...",
  cultivar: "—",
  stageLabel: "Hazır",
  dayNumber: 0,
  totalDays: 70,
  engineEnabled: false,
  estopActive: false,
  isDay: true,
  photoperiodText: "—",
  metrics: [],
  coverage: {
    minimum_required: 1,
    recommended_corners: 4,
    external_device_count: 0,
    has_minimum_external: false,
    has_recommended_corners: false,
    coverage_by_metric: { temperature: 0, humidity: 0, co2: 0 },
    ignored_actuator_sources: [],
    corners: [
      { corner: "nw", cornerLabel: "Kuzey-Batı (KB)", deviceName: "Atanmadı", connectionType: "Combo (T+RH+CO₂)", temperature: null, humidity: null, co2: null, quality: "missing" },
      { corner: "ne", cornerLabel: "Kuzey-Doğu (KD)", deviceName: "Atanmadı", connectionType: "Combo (T+RH+CO₂)", temperature: null, humidity: null, co2: null, quality: "missing" },
      { corner: "sw", cornerLabel: "Güney-Batı (GB)", deviceName: "Atanmadı", connectionType: "Combo (T+RH+CO₂)", temperature: null, humidity: null, co2: null, quality: "missing" },
      { corner: "se", cornerLabel: "Güney-Doğu (GD)", deviceName: "Atanmadı", connectionType: "Combo (T+RH+CO₂)", temperature: null, humidity: null, co2: null, quality: "missing" },
    ],
  },
  alarms: [],
  switches: [],
  i2cDevices: [],
  iotCandidates: [],
  iotDevices: [],
  envSensors: [],
  connections: [],
  cameras: [],
  pumps: [],
  rules: [],
  journal: [],
  plants: [],
  photos: [],
  genetics: [],
  nutrients: [],
  profiles: [],
  chart24h: [],
};

interface AppRoute {
  section: NavSection;
  growTab: "journal" | "plants" | "photos";
  monitoringTab: "telemetry" | "devices";
  libraryTab: "genetics" | "nutrients" | "profiles" | "area";
}

function parseRoute(pathname: string): AppRoute {
  const parts = pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
  const first = parts[0] || "cockpit";
  const second = parts[1] || "";

  const section: NavSection =
    first === "grow" || first === "automation" || first === "monitoring" || first === "local" || first === "iot" || first === "library"
      ? first
      : "cockpit";

  const growTab =
    second === "plants" || second === "photos" ? second : "journal";
  const monitoringTab = second === "devices" ? "devices" : "telemetry";
  const libraryTab =
    second === "nutrients" || second === "profiles" || second === "area" ? second : "genetics";

  return { section, growTab, monitoringTab, libraryTab };
}

function buildPath(section: NavSection, subtab?: string): string {
  if (section === "cockpit" || section === "automation" || section === "local" || section === "iot") return `/${section}`;
  if (subtab) return `/${section}/${subtab}`;
  if (section === "grow") return "/grow/journal";
  if (section === "monitoring") return "/monitoring/telemetry";
  if (section === "library") return "/library/genetics";
  return "/cockpit";
}

export function App() {
  const [token, setToken] = useState<string>(() => getStoredToken());
  const [tokenInput, setTokenInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const section = route.section;
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string>("");
  const [initialLoading, setInitialLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [busyCount, setBusyCount] = useState(0);
  const [state, setState] = useState<GrowOsState>(INITIAL_EMPTY_STATE);

  const navigate = useCallback((nextSection: NavSection, subtab?: string, replace = false) => {
    const nextPath = buildPath(nextSection, subtab);
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState(null, "", nextPath);
      } else {
        window.history.pushState(null, "", nextPath);
      }
    }
    setRoute(parseRoute(nextPath));
  }, []);

  useEffect(() => {
    if (window.location.pathname === "/") {
      window.history.replaceState(null, "", "/cockpit");
    }
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? "" : curr));
    }, 3200);
  };

  const bootstrapRef = useRef<any>(null);
  const historyRef = useRef<any[]>([]);

  const refreshLive = useCallback(async (authToken: string) => {
    setBusyCount((c) => c + 1);
    try {
      const [bootstrap, cockpit, hTemp, hRh, hPh, hEc] = await Promise.all([
        apiGet<any>("/api/v1/bootstrap", authToken),
        apiGet<any>("/api/v1/cockpit", authToken),
        apiGet<any>("/api/v1/telemetry/history?hours=24&channel_id=air_temperature&limit=600", authToken).catch(() => ({ samples: [] })),
        apiGet<any>("/api/v1/telemetry/history?hours=24&channel_id=humidity&limit=600", authToken).catch(() => ({ samples: [] })),
        apiGet<any>("/api/v1/telemetry/history?hours=24&channel_id=ph&limit=600", authToken).catch(() => ({ samples: [] })),
        apiGet<any>("/api/v1/telemetry/history?hours=24&channel_id=ec&limit=600", authToken).catch(() => ({ samples: [] })),
      ]);
      const samples = [
        ...(Array.isArray(hTemp?.samples) ? hTemp.samples : []),
        ...(Array.isArray(hRh?.samples) ? hRh.samples : []),
        ...(Array.isArray(hPh?.samples) ? hPh.samples : []),
        ...(Array.isArray(hEc?.samples) ? hEc.samples : []),
      ];
      bootstrapRef.current = bootstrap;
      historyRef.current = samples;
      setState(mapBackendToOsState(bootstrap, cockpit, samples));
      setAuthError("");
    } finally {
      setBusyCount((c) => Math.max(0, c - 1));
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const controller = new AbortController();

    async function connectSse() {
      try {
        const res = await fetch("/api/v1/events", {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine || !bootstrapRef.current) continue;
            try {
              const cockpit = JSON.parse(dataLine.slice(5).trim());
              setState(mapBackendToOsState(bootstrapRef.current, cockpit, historyRef.current));
            } catch {
              // ignore malformed SSE frame
            }
          }
        }
      } catch {
        // reconnect unless aborted
      }
      if (!cancelled) {
        reconnectTimer = setTimeout(() => void connectSse(), 4000);
      }
    }

    async function init() {
      try {
        await refreshLive(token);
        if (!cancelled) {
          void connectSse();
        }
      } catch {
        if (!cancelled) {
          setAuthError("Oturum doğrulanamadı. Erişim anahtarını kontrol edin.");
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
      controller.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [token, refreshLive]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    try {
      await apiGet("/api/v1/system", trimmed);
      setStoredToken(trimmed);
      setToken(trimmed);
      setAuthError("");
    } catch {
      setAuthError("Geçersiz erişim anahtarı.");
    }
  };

  const handleToggleSwitch = async (id: string) => {
    const target = state.switches.find((s) => s.id === id);
    if (!target || !token) return;
    try {
      await apiPost("/api/v1/devices/switch", { device_id: id, state: !target.state }, token);
      await refreshLive(token);
      showToast(`${target.name} ${!target.state ? "açıldı" : "kapatıldı"}.`);
    } catch (err: any) {
      showToast(err?.message || "Anahtar komutu gönderilemedi.");
    }
  };

  const handleEstop = async () => {
    if (!token) return;
    try {
      await apiPost("/api/v1/automation/estop", { turn_off_switches: true }, token);
      await refreshLive(token);
      showToast("E-STOP komutu cihaza gönderildi.");
    } catch (err: any) {
      showToast(err?.message || "E-STOP gönderilemedi.");
    }
  };

  const handleAddNote = async (note: string, type: "note" | "measurement" = "note") => {
    if (!token) return;
    try {
      await apiPost(
        "/api/v1/journal/events",
        { type: type === "note" ? "user_note" : "reservoir_volume", note },
        token
      );
      await refreshLive(token);
      showToast("Günlük kaydı cihaza işlendi.");
    } catch (err: any) {
      showToast(err?.message || "Kayıt eklenemedi.");
    }
  };

  const handleAddMeasurement = async (ph: number, ec: number, waterTemp: number, note: string) => {
    if (!token) return;
    try {
      await apiPost(
        "/api/v1/journal/events",
        {
          type: "user_note",
          note: `Manuel Ölçüm — pH: ${ph}, EC: ${ec} mS/cm, Su Sıcaklığı: ${waterTemp} °C${note ? ` · ${note}` : ""}`,
        },
        token
      );
      await refreshLive(token);
      showToast("Ölçüm günlüğe kaydedildi.");
    } catch (err: any) {
      showToast(err?.message || "Ölçüm kaydedilemedi.");
    }
  };

  const handleAddPlant = async (name: string, cultivar: string, slot: string) => {
    if (!token) return;
    try {
      await apiPost("/api/v1/tracking/plants/save", { name, cultivar, slot }, token);
      await refreshLive(token);
      showToast(`${name} (${slot}) kaydedildi.`);
    } catch (err: any) {
      showToast(err?.message || "Bitki kaydedilemedi.");
    }
  };

  const handleMovePlant = async (plantId: string, newSlot: string) => {
    if (!token) return;
    try {
      await apiPost("/api/v1/tracking/plants/move", { plant_id: plantId, slot: newSlot }, token);
      await refreshLive(token);
      showToast(`Bitki konumu güncellendi: ${newSlot}`);
    } catch (err: any) {
      showToast(err?.message || "Bitki taşınamadı.");
    }
  };

  const handleAssignCornerSensor = async (corner: CornerSlot | "", deviceId: string) => {
    try {
      await apiPost("/api/v1/devices/corner", { device_id: deviceId, corner }, token);
      await refreshLive(token);
      showToast(corner ? `${corner.toUpperCase()} köşesi güncellendi.` : "Köşe ataması kaldırıldı.");
    } catch (err: any) {
      showToast(err?.message || "Köşe ataması kaydedilemedi.");
    }
  };

  if (!token) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div className="os-brand-mark">
              <Leaf size={18} />
            </div>
            <div>
              <strong style={{ fontSize: 18 }}>GrowAsist OS</strong>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                Otonom Yetiştirme Kontrol Merkezi
              </div>
            </div>
          </div>

          <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
            <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
              Cihaz Erişim Anahtarı (Bearer Token)
              <input
                className="input"
                type="password"
                placeholder="Erişim anahtarınızı girin"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                required
              />
            </label>
            {authError && <div style={{ fontSize: 12, color: "var(--accent-red)" }}>{authError}</div>}
            <button className="btn btn-primary" type="submit">
              Sisteme Bağlan
            </button>
          </form>
        </div>
      </div>
    );
  }

  const sectionTitles: Record<NavSection, { title: string; subtitle: string }> = {
    cockpit: {
      title: `${state.areaName} · Canlı Kokpit`,
      subtitle: `${state.dimensions} · ${state.method}`,
    },
    grow: {
      title: "Yetiştirme & Günlük",
      subtitle: "Kronolojik kayıtlar, bitki konumları ve fotoğraf arşivi",
    },
    automation: {
      title: "Otomasyon & Dozaj Güvenliği",
      subtitle: "Işık takvimi, VPD kuralları ve EZO-PMP günlük dozaj bütçesi",
    },
    monitoring: {
      title: "İzleme & Kameralar",
      subtitle: "Canlı telemetri grafikleri, köşe kapsama durumu ve ONVIF kameralar",
    },
    local: {
      title: "Yerel I²C Cihazları",
      subtitle: "Pi I²C veri yoluna doğrudan bağlı problar, pompalar ve yerel sensörler",
    },
    iot: {
      title: "Wi-Fi & Ağ IoT Cihazları",
      subtitle: "Shelly, Dreo, ACFreedom (Baymak), Tapo ve kameralar için tek merkezden ekleme ve entity kontrolü",
    },
    library: {
      title: "Kütüphane & Sistem Ayarları",
      subtitle: "249 genetik, 367 besin ürünü, bağımsız profiller ve alan kurulumu",
    },
  };

  if (initialLoading && !bootstrapRef.current) {
    return (
      <div className="os-loading-screen">
        <div style={{ display: "grid", justifyItems: "center", gap: 12 }}>
          <Loader2 size={28} className="spin" style={{ color: "var(--accent-green)" }} />
          <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>GrowAsist OS yükleniyor...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="os-shell">
      {busyCount > 0 && <div className="os-top-progress" aria-label="İşlem sürüyor" />}
      <aside className={`os-sidebar ${mobileNavOpen ? "open" : ""}`}>
        <div className="os-brand">
          <div className="os-brand-mark">
            <Leaf size={18} />
          </div>
          <div className="os-brand-text">
            <strong>GrowAsist OS</strong>
            <span>Autonomous Core</span>
          </div>
        </div>

        <nav className="os-nav" aria-label="Ana menü">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge =
              item.id === "cockpit" && state.alarms.length > 0
                ? state.alarms.length
                : item.id === "monitoring"
                  ? `${state.coverage.external_device_count}/4`
                  : item.id === "local"
                    ? state.i2cDevices.filter((d) => d.status === "enrolled").length
                    : item.id === "iot"
                      ? state.iotDevices.length
                      : null;
            return (
              <button
                key={item.id}
                className={`os-nav-item ${section === item.id ? "active" : ""}`}
                onClick={() => {
                  navigate(item.id);
                  setMobileNavOpen(false);
                }}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {badge !== null && (
                  <span
                    className={`os-nav-badge ${
                      !state.coverage.has_minimum_external && item.id === "monitoring" ? "warn" : ""
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="os-sidebar-foot">
          <button className="btn btn-sm" onClick={() => setOnboardingOpen(true)}>
            <Sparkles size={13} style={{ color: "var(--accent-green)" }} />
            Kurulum Sihirbazı (3 Adım)
          </button>

          <button
            className="btn btn-sm"
            onClick={() => {
              clearStoredToken();
              setToken("");
            }}
          >
            <Lock size={13} /> Oturumu Kilitle
          </button>
        </div>
      </aside>

      <main className="os-main">
        <header className="os-topbar">
          <div className="os-topbar-left">
            <button
              className="btn btn-sm mobile-nav-btn"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Menüyü aç"
            >
              <Menu size={16} />
            </button>
            <div className="os-topbar-title">
              <h1>{sectionTitles[section].title}</h1>
              <p>{sectionTitles[section].subtitle}</p>
            </div>
          </div>

          <div className="os-topbar-actions">
            <span className={`pill ${state.estopActive ? "danger" : state.engineEnabled ? "ok" : "warn"}`}>
              {state.estopActive ? "E-STOP AKTİF" : state.engineEnabled ? "Otonom: Aktif" : "Otonom: Beklemede"}
            </span>

            <button className="btn btn-estop btn-sm" onClick={handleEstop}>
              <AlertOctagon size={14} /> E-STOP
            </button>
          </div>
        </header>

        <div className="os-content">
          {section === "cockpit" && (
            <CockpitView
              data={state}
              token={token}
              onNavigate={(sec) => navigate(sec)}
              onToggleSwitch={handleToggleSwitch}
              onQuickNote={() => navigate("grow", "journal")}
            />
          )}
          {section === "grow" && (
            <GrowView
              data={state}
              activeTab={route.growTab}
              onTabChange={(t) => navigate("grow", t)}
              onAddJournalNote={handleAddNote}
              onAddMeasurement={handleAddMeasurement}
              onAddPlant={handleAddPlant}
              onMovePlant={handleMovePlant}
              onUploadPhoto={() => showToast("Fotoğraf yükleme işlemi için dosya seçin.")}
              onStartCycle={async (payload) => {
                try {
                  await apiPost("/api/v1/cultivations/start", payload, token);
                  await refreshLive(token);
                  showToast("Yeni yetiştirme döngüsü başlatıldı.");
                } catch (err: any) {
                  showToast(err?.message || "Döngü başlatılamadı.");
                }
              }}
              onAssignProfile={async (growProfileId, stage) => {
                try {
                  await apiPost(
                    "/api/v1/cultivations/profile",
                    { cultivation_id: state.cycleId, grow_profile_id: growProfileId, stage },
                    token
                  );
                  await refreshLive(token);
                  showToast("Profil aktif döngüye bağlandı.");
                } catch (err: any) {
                  showToast(err?.message || "Profil döngüye bağlanamadı.");
                }
              }}
              onSelectStage={async (stage) => {
                try {
                  await apiPost("/api/v1/cultivations/stage", { stage }, token);
                  await refreshLive(token);
                  showToast("Döngü aşaması güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Aşama değiştirilemedi.");
                }
              }}
              onFinishCycle={async () => {
                try {
                  await apiPost("/api/v1/cultivations/finish", {}, token);
                  await refreshLive(token);
                  showToast("Döngü tamamlandı ve arşivlendi.");
                } catch (err: any) {
                  showToast(err?.message || "Döngü sonlandırılamadı.");
                }
              }}
            />
          )}
          {section === "automation" && (
            <AutomationView
              data={state}
              onToggleEngine={async () => {
                await apiPost("/api/v1/automation/config", { engine_enabled: !state.engineEnabled }, token).catch(() => {});
                await refreshLive(token);
              }}
              onTriggerEstop={handleEstop}
              onToggleRule={() => showToast("Kural güncelleme isteği gönderildi.")}
              onDosePump={async (pumpId, ml) => {
                await apiPost("/api/v1/dosing/atlas", { pump_id: pumpId, volume_ml: ml }, token).catch(() => {});
                await refreshLive(token);
              }}
              onCalibratePump={() => showToast("Kalibrasyon cihaza gönderildi.")}
            />
          )}
          {section === "monitoring" && (
            <MonitoringView
              data={state}
              token={token}
              activeTab={route.monitoringTab}
              onTabChange={(t) => navigate("monitoring", t)}
              onAssignCornerSensor={handleAssignCornerSensor}
              onToggleSwitch={handleToggleSwitch}
              onDiscoverI2C={async () => {
                try {
                  await apiPost("/api/v1/i2c/discover", { automatic: false }, token);
                  await refreshLive(token);
                  showToast("I²C veri yolu tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "I²C taraması başarısız.");
                }
              }}
              onEnrollI2C={async (candidateId, driver) => {
                try {
                  await apiPost("/api/v1/i2c/enroll", { candidate_id: candidateId, driver }, token);
                  await refreshLive(token);
                  showToast("I²C cihazı sisteme eklendi.");
                } catch (err: any) {
                  showToast(err?.message || "I²C cihazı eklenemedi.");
                }
              }}
              onRemoveI2C={async (address) => {
                try {
                  await apiPost("/api/v1/i2c/remove", { address }, token);
                  await refreshLive(token);
                  showToast("I²C cihazı kaldırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "I²C cihazı kaldırılamadı.");
                }
              }}
              onCalibrateI2C={async (address) => {
                try {
                  await apiPost("/api/v1/i2c/calibrate", { address, command: "status" }, token);
                  await refreshLive(token);
                  showToast("I²C kalibrasyon komutu gönderildi.");
                } catch (err: any) {
                  showToast(err?.message || "Kalibrasyon başarısız.");
                }
              }}
              onDiscoverNetwork={async () => {
                try {
                  await apiPost("/api/v1/network/discover", { timeout: 4, mode: "iot" }, token);
                  await refreshLive(token);
                  showToast("Yerel ağ tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "Ağ taraması başarısız.");
                }
              }}
              onEnrollNetwork={async (candidateId, role) => {
                try {
                  await apiPost("/api/v1/network/enroll", { candidate_id: candidateId, role, confirm_identity: true }, token);
                  await refreshLive(token);
                  showToast("IoT cihazı sisteme eklendi.");
                } catch (err: any) {
                  showToast(err?.message || "IoT cihazı eklenemedi.");
                }
              }}
              onRemoveNetwork={async (deviceId) => {
                try {
                  await apiPost("/api/v1/network/remove", { device_id: deviceId }, token);
                  await refreshLive(token);
                  showToast("IoT cihazı kaldırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "IoT cihazı kaldırılamadı.");
                }
              }}
              onSaveConnection={async (payload) => {
                try {
                  await apiPost("/api/v1/connections/save", payload, token);
                  await refreshLive(token);
                  showToast("Bağlantı kaydedildi.");
                } catch (err: any) {
                  showToast(err?.message || "Bağlantı kaydedilemedi.");
                }
              }}
              onDiscoverConnection={async (connectionId) => {
                try {
                  await apiPost("/api/v1/connections/discover", { connection_id: connectionId }, token);
                  await refreshLive(token);
                  showToast("Bağlantı cihazları tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "Bağlantı taranamadı.");
                }
              }}
              onRemoveConnection={async (connectionId) => {
                try {
                  await apiPost("/api/v1/connections/remove", { connection_id: connectionId, id: connectionId }, token);
                  await refreshLive(token);
                  showToast("Bağlantı silindi.");
                } catch (err: any) {
                  showToast(err?.message || "Bağlantı silinemedi.");
                }
              }}
            />
          )}
          {section === "local" && (
            <LocalDevicesView
              data={state}
              onDiscoverI2C={async () => {
                try {
                  await apiPost("/api/v1/i2c/discover", { automatic: false }, token);
                  await refreshLive(token);
                  showToast("I²C veri yolu tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "I²C taraması başarısız.");
                }
              }}
              onEnrollI2C={async (candidateId, driver) => {
                try {
                  await apiPost("/api/v1/i2c/enroll", { candidate_id: candidateId, driver }, token);
                  await refreshLive(token);
                  showToast("I²C cihazı sisteme eklendi.");
                } catch (err: any) {
                  showToast(err?.message || "I²C cihazı eklenemedi.");
                }
              }}
              onRemoveI2C={async (address) => {
                try {
                  await apiPost("/api/v1/i2c/remove", { address }, token);
                  await refreshLive(token);
                  showToast("I²C cihazı kaldırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "I²C cihazı kaldırılamadı.");
                }
              }}
              onCalibrateI2C={async (address) => {
                try {
                  await apiPost("/api/v1/i2c/calibrate", { address, command: "status" }, token);
                  await refreshLive(token);
                  showToast("I²C kalibrasyon komutu gönderildi.");
                } catch (err: any) {
                  showToast(err?.message || "Kalibrasyon başarısız.");
                }
              }}
            />
          )}
          {section === "iot" && (
            <IoTDevicesView
              data={state}
              token={token}
              onDiscoverNetwork={async () => {
                try {
                  await apiPost("/api/v1/network/discover", { timeout: 4, mode: "iot" }, token);
                  await refreshLive(token);
                  showToast("Yerel ağ tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "Ağ taraması başarısız.");
                }
              }}
              onEnrollNetwork={async (candidateId, role) => {
                try {
                  await apiPost("/api/v1/network/enroll", { candidate_id: candidateId, role, confirm_identity: true }, token);
                  await refreshLive(token);
                  showToast("IoT cihazı sisteme eklendi.");
                } catch (err: any) {
                  showToast(err?.message || "IoT cihazı eklenemedi.");
                }
              }}
              onRemoveDevice={async (deviceId, connectionId) => {
                try {
                  await apiPost("/api/v1/network/remove", { device_id: deviceId }, token);
                  if (connectionId) {
                    await apiPost("/api/v1/connections/remove", { connection_id: connectionId, id: connectionId }, token).catch(() => {});
                  }
                  await refreshLive(token);
                  showToast("IoT cihazı kaldırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "IoT cihazı kaldırılamadı.");
                }
              }}
              onSaveConnection={async (payload) => {
                try {
                  const saved = await apiPost<any>("/api/v1/connections/save", payload, token);
                  const connId = saved?.id || saved?.connection?.id;
                  if (connId) {
                    const disc = await apiPost<any>("/api/v1/connections/discover", { connection_id: connId }, token).catch(() => null);
                    const ids = Array.isArray(disc?.devices) ? disc.devices.map((d: any) => d.id).filter(Boolean) : [];
                    if (ids.length > 0) {
                      await apiPost("/api/v1/connections/enroll", { connection_id: connId, device_ids: ids }, token);
                    }
                  }
                  await refreshLive(token);
                  showToast("IoT cihazı eklendi ve entityleri tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "IoT cihazı eklenemedi.");
                }
              }}
              onDiscoverConnection={async (connectionId) => {
                try {
                  const disc = await apiPost<any>("/api/v1/connections/discover", { connection_id: connectionId }, token);
                  const ids = Array.isArray(disc?.devices) ? disc.devices.map((d: any) => d.id).filter(Boolean) : [];
                  if (ids.length > 0) {
                    await apiPost("/api/v1/connections/enroll", { connection_id: connectionId, device_ids: ids }, token);
                  }
                  await refreshLive(token);
                  showToast("Cihaz entityleri güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Cihaz taranamadı.");
                }
              }}
              onSwitchDevice={async (deviceId, channelId, on) => {
                try {
                  await apiPost("/api/v1/devices/switch", { device_id: deviceId, channel_id: channelId, on, confirmed: true }, token);
                  await refreshLive(token);
                } catch (err: any) {
                  showToast(err?.message || "Anahtar komutu uygulanamadı.");
                }
              }}
              onControlDevice={async (deviceId, values) => {
                try {
                  await apiPost("/api/v1/devices/control", { device_id: deviceId, values }, token);
                  await refreshLive(token);
                  showToast("Cihaz ayarı uygulandı.");
                } catch (err: any) {
                  showToast(err?.message || "Cihaz ayarı uygulanamadı.");
                }
              }}
              onAssignCorner={async (deviceId, corner) => {
                await handleAssignCornerSensor(corner, deviceId);
              }}
            />
          )}
          {section === "library" && (
            <LibraryView
              data={state}
              activeTab={route.libraryTab}
              onTabChange={(t) => navigate("library", t)}
              onOpenOnboarding={() => setOnboardingOpen(true)}
              onToggleNutrientInventory={async (id) => {
                try {
                  await apiPost("/api/v1/nutrients/catalog/add", { product_id: id }, token);
                  await refreshLive(token);
                  showToast("Besin envanteri güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Besin envanteri güncellenemedi.");
                }
              }}
              onCreateProfile={async (p) => {
                try {
                  const profileId = `prof_${Date.now()}`;
                  const baseStage = {
                    enabled: true,
                    day_temperature: p.day_temperature,
                    night_temperature: p.night_temperature,
                    humidity: p.humidity,
                    vpd: p.vpd,
                    ph_min: p.ph_min,
                    ph_max: p.ph_max,
                    ec_min: p.ec_min,
                    ec_max: p.ec_max,
                    water_temperature: 19.5,
                    photoperiod: 18,
                  };
                  await apiPost(
                    "/api/v1/grow-profiles",
                    {
                      profile_id: profileId,
                      values: {
                        name: p.name,
                        stages: {
                          germination: { ...baseStage, days: 7 },
                          early_veg: { ...baseStage, days: 14 },
                          veg: { ...baseStage, days: 21 },
                          bloom: { ...baseStage, photoperiod: 12, days: 56 },
                        },
                      },
                    },
                    token
                  );
                  await refreshLive(token);
                  showToast(`"${p.name}" profili oluşturuldu.`);
                } catch (err: any) {
                  showToast(err?.message || "Profil oluşturulamadı.");
                }
              }}
              onDuplicateProfile={async (id) => {
                try {
                  const src = state.profiles.find((pr) => pr.id === id);
                  if (!src?.raw) return;
                  const copyId = `${id}_copy_${Date.now().toString().slice(-4)}`;
                  await apiPost(
                    "/api/v1/grow-profiles",
                    {
                      profile_id: copyId,
                      values: { ...src.raw, id: copyId, name: `${src.name} (Kopya)` },
                    },
                    token
                  );
                  await refreshLive(token);
                  showToast("Profil kopyalandı.");
                } catch (err: any) {
                  showToast(err?.message || "Profil kopyalanamadı.");
                }
              }}
              onDeleteProfile={async (id) => {
                try {
                  await apiPost("/api/v1/grow-profiles/remove", { profile_id: id }, token);
                  await refreshLive(token);
                  showToast("Profil silindi.");
                } catch (err: any) {
                  showToast(err?.message || "Profil silinemedi.");
                }
              }}
              onApplyProfileToCycle={async (id) => {
                try {
                  await apiPost(
                    "/api/v1/cultivations/profile",
                    { cultivation_id: state.cycleId, grow_profile_id: id },
                    token
                  );
                  await refreshLive(token);
                  showToast("Profil aktif döngüye bağlandı.");
                } catch (err: any) {
                  showToast(err?.message || "Profil döngüye bağlanamadı.");
                }
              }}
              onUpdateArea={async (name) => {
                await apiPost("/api/v1/settings/growing-area", { name }, token).catch(() => {});
                await refreshLive(token);
                showToast("Alan ayarları kaydedildi.");
              }}
              onExportBackup={() => {
                const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `growasist-backup-${Date.now()}.json`;
                a.click();
                showToast("JSON yedek dosyası indirildi.");
              }}
            />
          )}
        </div>
      </main>

      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onComplete={() => {
          navigate("cockpit");
          showToast("Kurulum tamamlandı.");
        }}
      />

      {toastMsg && (
        <div
          style={{
            position: "fixed",
            bottom: 22,
            right: 24,
            zIndex: 80,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 16px",
            borderRadius: 10,
            background: "var(--bg-elevated)",
            border: "1px solid rgba(52, 211, 153, 0.45)",
            color: "var(--text-primary)",
            fontSize: 13,
            boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
          }}
        >
          <CheckCircle2 size={15} style={{ color: "var(--accent-green)" }} />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
