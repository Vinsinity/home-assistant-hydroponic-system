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
import type { ChartsMap } from "./components/InlineMetricChart";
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
  sensorChannels: [],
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
  nutrientPrograms: [],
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
  const [authMode, setAuthMode] = useState<"user" | "token">("user");
  const [usernameInput, setUsernameInput] = useState("admin");
  const [passwordInput, setPasswordInput] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [currentUser, setCurrentUser] = useState<{ id: string; username: string; display_name: string; role: "admin" | "operator" | "viewer" } | null>(null);
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const section = route.section;
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string>("");
  const [initialLoading, setInitialLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [busyCount, setBusyCount] = useState(0);
  const [chartsMap, setChartsMap] = useState<ChartsMap>({});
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
  const catalogsRef = useRef<any>(null);
  const cockpitRef = useRef<any>(null);
  const historyRef = useRef<any[]>([]);
  const sectionRef = useRef<NavSection>(section);
  sectionRef.current = section;

  const mergeAndSetState = useCallback((patch: Record<string, any>, nextCockpit?: any) => {
    const merged = { ...(bootstrapRef.current || {}), ...patch };
    bootstrapRef.current = merged;
    if (nextCockpit) cockpitRef.current = nextCockpit;
    if (merged.current_user) setCurrentUser(merged.current_user);
    setState(mapBackendToOsState(merged, cockpitRef.current || {}));
  }, []);

  const refreshLive = useCallback(async (authToken: string) => {
    setBusyCount((c) => c + 1);
    try {
      const sec = sectionRef.current;
      const [meRes, cockpit, trackingState, devicesState, autoState, journalState] = await Promise.all([
        apiGet<any>("/api/v1/auth/me", authToken),
        apiGet<any>("/api/v1/cockpit", authToken),
        apiGet<any>("/api/v1/tracking/overview", authToken),
        apiGet<any>("/api/v1/devices/state", authToken),
        sec === "automation" || sec === "library" || sec === "grow"
          ? apiGet<any>("/api/v1/automation/state", authToken)
          : Promise.resolve(null),
        sec === "grow"
          ? apiGet<any>("/api/v1/journal/recent?limit=100", authToken)
          : Promise.resolve(null),
      ]);
      mergeAndSetState(
        {
          ...(catalogsRef.current || {}),
          ...trackingState,
          ...devicesState,
          ...(autoState || {}),
          ...(journalState || {}),
          current_user: meRes?.user || null,
        },
        cockpit
      );
      setAuthError("");
    } finally {
      setBusyCount((c) => Math.max(0, c - 1));
      setInitialLoading(false);
    }
  }, [mergeAndSetState]);

  // Lazy-load section-specific data only when navigating to that section.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    async function loadSectionData() {
      const tasks: Array<Promise<Record<string, any>>> = [];
      if (section === "grow") {
        tasks.push(apiGet<any>("/api/v1/journal/recent?limit=100", token));
        if (!bootstrapRef.current?.grow_profiles) {
          tasks.push(apiGet<any>("/api/v1/automation/state", token));
        }
        if (!catalogsRef.current) {
          tasks.push(
            apiGet<any>("/api/v1/catalogs", token).then((c) => {
              catalogsRef.current = c;
              return c;
            })
          );
        }
      } else if (section === "automation") {
        tasks.push(apiGet<any>("/api/v1/automation/state", token));
      } else if (section === "library") {
        tasks.push(apiGet<any>("/api/v1/automation/state", token));
        if (!catalogsRef.current) {
          tasks.push(
            apiGet<any>("/api/v1/catalogs", token).then((c) => {
              catalogsRef.current = c;
              return c;
            })
          );
        }
      }
      if (tasks.length === 0) return;
      try {
        const results = await Promise.all(tasks);
        if (cancelled) return;
        const patch = Object.assign({}, ...results);
        mergeAndSetState(patch);
      } catch {
        // ignore transient errors; toast/SSE handles live state
      }
    }
    void loadSectionData();
    return () => {
      cancelled = true;
    };
  }, [section, token, mergeAndSetState]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let ws: WebSocket | null = null;

    function connectLiveWs() {
      if (cancelled) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/api/v1/ws/live?hours=24&points=48&token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === "snapshot" && msg.charts && typeof msg.charts === "object") {
            setChartsMap(msg.charts);
          } else if (msg?.type === "tick" && Array.isArray(msg.readings)) {
            const ts = Number(msg.timestamp || Math.floor(Date.now() / 1000));
            setChartsMap((prev) => {
              const next: ChartsMap = { ...prev };
              for (const r of msg.readings) {
                if (typeof r?.value !== "number" || !Number.isFinite(r.value)) continue;
                const key = `${r.device_id}:${r.channel_id}`;
                const arr = next[key] || [];
                const last = arr[arr.length - 1];
                if (!last || ts - last.timestamp >= 25) {
                  next[key] = [...arr.slice(-47), { timestamp: ts, value: r.value }];
                }
              }
              return next;
            });
          }
          if (msg?.cockpit && bootstrapRef.current) {
            cockpitRef.current = msg.cockpit;
            setState(mapBackendToOsState(bootstrapRef.current, msg.cockpit, historyRef.current));
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          reconnectTimer = setTimeout(connectLiveWs, 3000);
        }
      };
    }

    async function init() {
      try {
        await refreshLive(token);
        if (!cancelled) {
          connectLiveWs();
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
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [token, refreshLive]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === "token") {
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
      return;
    }
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: usernameInput.trim(), password: passwordInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.result?.token) {
        setAuthError(data?.message || "Kullanıcı adı veya şifre hatalı.");
        return;
      }
      setStoredToken(data.result.token);
      if (data.result.user) setCurrentUser(data.result.user);
      setToken(data.result.token);
      setPasswordInput("");
      setAuthError("");
    } catch {
      setAuthError("Sunucuya bağlanılamadı.");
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
      await apiPost(
        "/api/v1/tracking/plants/save",
        {
          label: name,
          cultivar,
          slot,
          catalog_plant_id: "cannabis",
          cultivation_id: state.cycleId || undefined,
        },
        token
      );
      await refreshLive(token);
      showToast(`${name} (${slot}) kaydedildi.`);
    } catch (err: any) {
      showToast(err?.message || "Bitki kaydedilemedi.");
    }
  };

  const handleUpdatePlant = async (
    plantId: string,
    label: string,
    cultivar: string,
    slot: string,
    prevSlot: string
  ) => {
    if (!token) return;
    try {
      await apiPost(
        "/api/v1/tracking/plants/save",
        {
          plant_id: plantId,
          label,
          cultivar,
          cultivation_id: state.cycleId || undefined,
        },
        token
      );
      if (slot && slot !== prevSlot) {
        await apiPost("/api/v1/tracking/plants/move", { plant_id: plantId, slot }, token);
      }
      await refreshLive(token);
      showToast(`${label} güncellendi.`);
    } catch (err: any) {
      showToast(err?.message || "Bitki güncellenemedi.");
    }
  };

  const handleArchivePlant = async (plantId: string) => {
    if (!token) return;
    try {
      await apiPost("/api/v1/tracking/plants/remove", { plant_id: plantId }, token);
      await refreshLive(token);
      showToast("Bitki kalıcı olarak silindi.");
    } catch (err: any) {
      showToast(err?.message || "Bitki silinemedi.");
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

          <div className="subtabs" style={{ marginBottom: 4 }}>
            <button
              type="button"
              className={`subtab ${authMode === "user" ? "active" : ""}`}
              onClick={() => { setAuthMode("user"); setAuthError(""); }}
            >
              Kullanıcı Girişi
            </button>
            <button
              type="button"
              className={`subtab ${authMode === "token" ? "active" : ""}`}
              onClick={() => { setAuthMode("token"); setAuthError(""); }}
            >
              API Token
            </button>
          </div>

          <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
            {authMode === "user" ? (
              <>
                <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Kullanıcı Adı
                  <input
                    className="input"
                    type="text"
                    placeholder="admin"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    required
                  />
                </label>
                <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Şifre
                  <input
                    className="input"
                    type="password"
                    placeholder="Şifrenizi girin"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    required
                  />
                </label>
              </>
            ) : (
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
            )}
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
      subtitle: "Cannabis genetik kataloğu, üretici besin envanteri, bağımsız profiller ve alan ayarları",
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
                  ? `${state.coverage.corners.filter((c) => c.quality === "valid").length}/4`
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
          {currentUser && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 6px", fontSize: 11.5, color: "var(--text-secondary)" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentUser.display_name}</span>
              <span className={`pill ${currentUser.role === "admin" ? "ok" : currentUser.role === "operator" ? "info" : "warn"}`} style={{ fontSize: 10 }}>
                {currentUser.role === "admin" ? "Admin" : currentUser.role === "operator" ? "Operatör" : "İzleyici"}
              </span>
            </div>
          )}
          <button className="btn btn-sm" onClick={() => setOnboardingOpen(true)}>
            <Sparkles size={13} style={{ color: "var(--accent-green)" }} />
            Kurulum Sihirbazı (3 Adım)
          </button>

          <button
            className="btn btn-sm"
            onClick={() => {
              if (token) {
                void fetch("/api/v1/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
              }
              clearStoredToken();
              setCurrentUser(null);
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
              chartsMap={chartsMap}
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
              onUpdatePlant={handleUpdatePlant}
              onArchivePlant={handleArchivePlant}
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
                const next = !state.engineEnabled;
                try {
                  await apiPost(
                    "/api/v1/automation/config",
                    { lighting_enabled: next, climate_enabled: next, dosing_enabled: next },
                    token
                  );
                  await refreshLive(token);
                  showToast(next ? "Otonom motor başlatıldı." : "Otonom motor durduruldu.");
                } catch (err: any) {
                  showToast(err?.message || "Otonom motor değiştirilemedi.");
                }
              }}
              onSaveAutomationConfig={async (payload) => {
                try {
                  await apiPost("/api/v1/automation/config", payload, token);
                  await refreshLive(token);
                  showToast("Otomasyon ayarları kaydedildi.");
                } catch (err: any) {
                  showToast(err?.message || "Otomasyon ayarları kaydedilemedi.");
                }
              }}
              onTriggerEstop={handleEstop}
              onToggleRule={async (ruleId) => {
                const rawRules = state.automationConfig?.rawRules || [];
                const nextRules = rawRules.map((r: any) =>
                  r.id === ruleId ? { ...r, enabled: !Boolean(r.enabled ?? true) } : r
                );
                try {
                  await apiPost("/api/v1/automation/config", { climate_rules: nextRules }, token);
                  await refreshLive(token);
                  showToast("Kural durumu güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Kural güncellenemedi.");
                }
              }}
              onDosePump={async (pump, ml) => {
                try {
                  if (pump.address !== undefined && pump.channelId) {
                    await apiPost(
                      "/api/v1/dosing/test",
                      { address: pump.address, channel: pump.channelId, seconds: 2, speed: 80, confirmed: true },
                      token
                    );
                    showToast(`${pump.name} 2 sn test edildi.`);
                  } else {
                    await apiPost("/api/v1/dosing/atlas", { pump_id: pump.id, volume_ml: ml }, token);
                    showToast(`${pump.name} +${ml} mL dozajlandı.`);
                  }
                  await refreshLive(token);
                } catch (err: any) {
                  showToast(err?.message || "Pompa komutu başarısız.");
                }
              }}
              onAssignPumpFluid={async (pump, fluidId) => {
                try {
                  const hw = bootstrapRef.current?.hardware || {};
                  const assignments = JSON.parse(JSON.stringify(hw.device_assignments || []));
                  const target = assignments.find((a: any) => Number(a.address) === Number(pump.address));
                  if (!target) {
                    showToast("Motor kartı ataması bulunamadı.");
                    return;
                  }
                  if (Array.isArray(target.channels) && pump.channelId) {
                    const ch = target.channels.find((c: any) => String(c.id).toUpperCase() === String(pump.channelId).toUpperCase());
                    if (ch) ch.fluid_id = fluidId;
                  } else {
                    target.fluid_id = fluidId;
                  }
                  await apiPost("/api/v1/hardware", { device_assignments: assignments }, token);
                  await refreshLive(token);
                  showToast(`${pump.name} besin ataması güncellendi.`);
                } catch (err: any) {
                  showToast(err?.message || "Besin ataması kaydedilemedi.");
                }
              }}
              onStartCalibration={async (pump, seconds, speed) => {
                if (pump.address === undefined || !pump.channelId) {
                  showToast("Bu kanal için fiziksel motor adresi bulunamadı.");
                  return null;
                }
                try {
                  const res: any = await apiPost(
                    "/api/v1/dosing/calibration/start",
                    { address: pump.address, channel: pump.channelId, seconds, speed, confirmed: true },
                    token
                  );
                  showToast(`${pump.name} ${seconds} sn çalıştırıldı. Ölçülen mL değerini girin.`);
                  return res?.result?.token || null;
                } catch (err: any) {
                  showToast(err?.message || "Kalibrasyon başlatılamadı.");
                  return null;
                }
              }}
              onCompleteCalibration={async (runToken, volumeMl) => {
                try {
                  await apiPost(
                    "/api/v1/dosing/calibration/complete",
                    { token: runToken, volume_ml: volumeMl },
                    token
                  );
                  await refreshLive(token);
                  showToast("Pompa kalibrasyonu kaydedildi.");
                } catch (err: any) {
                  showToast(err?.message || "Kalibrasyon kaydedilemedi.");
                }
              }}
            />
          )}
          {section === "monitoring" && (
            <MonitoringView
              data={state}
              token={token}
              onNavigate={(sec) => navigate(sec)}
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
                  const connId = saved?.result?.id || saved?.id || saved?.connection?.id;
                  if (connId) {
                    const disc = await apiPost<any>("/api/v1/connections/discover", { connection_id: connId }, token).catch(() => null);
                    const list = disc?.result?.devices || disc?.devices;
                    const ids = Array.isArray(list) ? list.map((d: any) => d.id).filter(Boolean) : [];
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
                  const list = disc?.result?.devices || disc?.devices;
                  const ids = Array.isArray(list) ? list.map((d: any) => d.id).filter(Boolean) : [];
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
              token={token}
              currentUser={currentUser}
              activeTab={route.libraryTab}
              onTabChange={(t) => navigate("library", t)}
              onOpenOnboarding={() => setOnboardingOpen(true)}
              onToggleNutrientInventory={async (id) => {
                try {
                  const owned = state.nutrients.find((n) => n.id === id)?.inInventory;
                  if (owned) {
                    await apiPost("/api/v1/nutrients/inventory/remove", { catalog_id: id, id }, token);
                    await refreshLive(token);
                    showToast("Ürün envanterden çıkarıldı.");
                  } else {
                    await apiPost("/api/v1/nutrients/catalog/add", { catalog_id: id, product_id: id }, token);
                    await refreshLive(token);
                    showToast("Ürün envantere eklendi.");
                  }
                } catch (err: any) {
                  showToast(err?.message || "Besin envanteri güncellenemedi.");
                }
              }}
              onAddNutrientProgram={async (programId, scope) => {
                try {
                  const res: any = await apiPost(
                    "/api/v1/nutrient-programs/add",
                    { program_id: programId, scope },
                    token
                  );
                  await refreshLive(token);
                  const addedCount = Array.isArray(res?.added) ? res.added.length : 0;
                  showToast(
                    addedCount > 0
                      ? `Programdan ${addedCount} yeni ürün envantere eklendi.`
                      : "Programdaki tüm ürünler zaten envanterinizde."
                  );
                } catch (err: any) {
                  showToast(err?.message || "Besin programı eklenemedi.");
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
              onUpdateProfile={async (profileId, values) => {
                try {
                  await apiPost("/api/v1/grow-profiles", { profile_id: profileId, values }, token);
                  await refreshLive(token);
                  showToast(`"${values.name || profileId}" profili güncellendi.`);
                } catch (err: any) {
                  showToast(err?.message || "Profil güncellenemedi.");
                }
              }}
              onSaveCultivar={async (cultivar) => {
                try {
                  await apiPost(
                    "/api/v1/plants",
                    {
                      plant_id: "cannabis",
                      values: { cultivars: [cultivar] },
                    },
                    token
                  );
                  await refreshLive(token);
                  showToast(`"${cultivar.name}" genetik detayları kaydedildi.`);
                } catch (err: any) {
                  showToast(err?.message || "Genetik detayları kaydedilemedi.");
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
        data={state}
        onClose={() => setOnboardingOpen(false)}
        onSaveArea={async (areaName) => {
          await apiPost("/api/v1/settings/growing-area", { name: areaName }, token).catch(() => {});
          await refreshLive(token);
        }}
        onOpenDevices={() => navigate("iot")}
        onComplete={() => {
          navigate("cockpit");
          showToast("Kurulum güncellendi.");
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
