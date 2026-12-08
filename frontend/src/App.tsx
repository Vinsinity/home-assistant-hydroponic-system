import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertOctagon,
  BookOpen,
  Camera,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Gauge,
  Leaf,
  Loader2,
  Lock,
  Menu,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Wifi,
} from "lucide-react";
import {
  apiGet,
  apiPost,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "./api/client";
import type { CornerSlot, GrowOsState, NavSection } from "./types";
import { CockpitView } from "./views/CockpitView";
import type { ChartsMap } from "./components/InlineMetricChart";
import { GrowView } from "./views/GrowView";
import { AutomationView } from "./views/AutomationView";
import { DosingView } from "./views/DosingView";
import { LocalDevicesView } from "./views/LocalDevicesView";
import { IoTDevicesView } from "./views/IoTDevicesView";
import { NutrientsView } from "./views/NutrientsView";
import { NutrientDetailView } from "./views/NutrientDetailView";
import { AreaSettingsView } from "./views/AreaSettingsView";
import { UsersView } from "./views/UsersView";
import { GeneticsView } from "./views/GeneticsView";
import { GeneticDetailView } from "./views/GeneticDetailView";
import { ProfilesView } from "./views/ProfilesView";
import { ProfileEditorView } from "./views/ProfileEditorView";
import { buildSmartStageRecipes } from "./data/profileTemplates";
import { OnboardingModal } from "./components/OnboardingModal";

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Gauge }> = [
  { id: "cockpit", label: "Kokpit", icon: Gauge },
  { id: "journal", label: "Günlük", icon: BookOpen },
  { id: "plants", label: "Bitkiler", icon: Leaf },
  { id: "gallery", label: "Galeri", icon: Camera },
  { id: "automation", label: "Otomasyon", icon: Sparkles },
  { id: "dosing", label: "Dozaj", icon: FlaskConical },
  { id: "local", label: "Yerel Cihazlar", icon: Cpu },
  { id: "iot", label: "IoT Cihazları", icon: Wifi },
  { id: "profiles", label: "Yetiştirme Profilleri", icon: Sliders },
  { id: "genetics", label: "Genetikler", icon: Leaf },
  { id: "nutrients", label: "Besin Kataloğu", icon: FlaskConical },
  { id: "area", label: "Alan Ayarları", icon: Settings },
  { id: "users", label: "Kullanıcılar", icon: Shield },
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
  nutrientsTab: "catalog" | "program" | "inventory";
  profileId?: string;
  cultivarId?: string;
  nutrientId?: string;
}

function parseRoute(pathname: string): AppRoute {
  const parts = pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
  const first = parts[0] || "cockpit";
  const second = parts[1] || "";

  const section: NavSection =
    first === "journal" ||
    first === "plants" ||
    first === "gallery" ||
    first === "automation" ||
    first === "dosing" ||
    first === "local" ||
    first === "iot" ||
    first === "profiles" ||
    first === "genetics" ||
    first === "nutrients" ||
    first === "area" ||
    first === "users"
      ? first
      : "cockpit";

  const nutrientsTab =
    second === "program" ? "program" : second === "inventory" ? "inventory" : "catalog";
  const profileId = section === "profiles" && second ? decodeURIComponent(second) : undefined;
  const cultivarId = section === "genetics" && second ? decodeURIComponent(second) : undefined;
  const nutrientId =
    section === "nutrients" && second === "product" && parts[2]
      ? decodeURIComponent(parts[2])
      : undefined;

  return { section, nutrientsTab, profileId, cultivarId, nutrientId };
}

function buildPath(section: NavSection, subtab?: string): string {
  if (
    section === "cockpit" ||
    section === "journal" ||
    section === "plants" ||
    section === "gallery" ||
    section === "automation" ||
    section === "dosing" ||
    section === "local" ||
    section === "iot" ||
    section === "area" ||
    section === "users"
  ) {
    return `/${section}`;
  }
  if (section === "genetics") return subtab ? `/genetics/${subtab}` : "/genetics";
  if (section === "nutrients") return subtab && subtab !== "catalog" ? `/nutrients/${subtab}` : "/nutrients";
  if (section === "profiles") return subtab ? `/profiles/${subtab}` : "/profiles";
  if (subtab) return `/${section}/${subtab}`;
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
  const [hasLoadedCockpit, setHasLoadedCockpit] = useState<boolean>(false);
  const [busyCount, setBusyCount] = useState(0);
  const [chartsMap, setChartsMap] = useState<ChartsMap>({});
  const [state, setState] = useState<GrowOsState>(INITIAL_EMPTY_STATE);

  const plantsCatalogLoadedRef = useRef<boolean>(false);
  const nutrientsCatalogLoadedRef = useRef<boolean>(false);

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

  const applyDtoPatch = useCallback((patch: Partial<GrowOsState>) => {
    setState((prev) => ({
      ...prev,
      ...patch,
      counts: patch.counts ? { ...(prev.counts || { i2cEnrolled: 0, iotEnrolled: 0 }), ...patch.counts } : prev.counts,
    }));
  }, []);

  const runWithBusy = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusyCount((c) => c + 1);
    try {
      return await fn();
    } finally {
      setBusyCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const refreshCockpit = useCallback(async (authToken: string) => {
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/views/cockpit", authToken));
    applyDtoPatch(dto);
    setHasLoadedCockpit(true);
    setInitialLoading(false);
  }, [applyDtoPatch, runWithBusy]);

  const refreshGrow = useCallback(async (authToken: string) => {
    const [growDto, journalDto] = await runWithBusy(() =>
      Promise.all([
        apiGet<Partial<GrowOsState>>("/api/v1/views/grow", authToken),
        apiGet<{ journal: GrowOsState["journal"] }>("/api/v1/journal/entries?limit=60", authToken),
      ])
    );
    applyDtoPatch({ ...growDto, journal: journalDto.journal || [] });
  }, [applyDtoPatch, runWithBusy]);

  const refreshAutomation = useCallback(async (authToken: string) => {
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/views/automation", authToken));
    applyDtoPatch(dto);
  }, [applyDtoPatch, runWithBusy]);

  const refreshLocal = useCallback(async (authToken: string) => {
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/views/local-devices", authToken));
    applyDtoPatch(dto);
  }, [applyDtoPatch, runWithBusy]);

  const refreshIoT = useCallback(async (authToken: string) => {
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/views/iot-devices", authToken));
    applyDtoPatch(dto);
  }, [applyDtoPatch, runWithBusy]);

  const refreshPlantsCatalog = useCallback(async (authToken: string, force = false) => {
    if (plantsCatalogLoadedRef.current && !force) return;
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/catalogs/plants", authToken));
    plantsCatalogLoadedRef.current = true;
    applyDtoPatch(dto);
  }, [applyDtoPatch, runWithBusy]);

  const refreshNutrientsCatalog = useCallback(async (authToken: string, force = false) => {
    if (nutrientsCatalogLoadedRef.current && !force) return;
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/catalogs/nutrients", authToken));
    nutrientsCatalogLoadedRef.current = true;
    applyDtoPatch(dto);
  }, [applyDtoPatch, runWithBusy]);

  const refreshProfiles = useCallback(async (authToken: string) => {
    const dto = await runWithBusy(() => apiGet<Partial<GrowOsState>>("/api/v1/views/profiles", authToken));
    applyDtoPatch(dto);
  }, [applyDtoPatch, runWithBusy]);

  const ensureCycleCatalogs = useCallback(() => {
    if (!token) return;
    void refreshPlantsCatalog(token);
    void refreshNutrientsCatalog(token);
  }, [token, refreshPlantsCatalog, refreshNutrientsCatalog]);

  // Boot: ONLY GET /api/v1/auth/me + WS /api/v1/ws/live (zero duplicate HTTP cockpit/state/overview calls!)
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let ws: WebSocket | null = null;
    let gotFirstFrame = false;

    function connectLiveWs() {
      if (cancelled) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/api/v1/ws/live?hours=24&points=48&token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === "cockpit" && msg.data) {
            gotFirstFrame = true;
            if (fallbackTimer) {
              clearTimeout(fallbackTimer);
              fallbackTimer = null;
            }
            applyDtoPatch(msg.data);
            setHasLoadedCockpit(true);
            setInitialLoading(false);
          } else if (msg?.type === "charts" && msg.charts && typeof msg.charts === "object") {
            setChartsMap(msg.charts);
          } else if (msg?.type === "tick") {
            if (msg.data) {
              gotFirstFrame = true;
              applyDtoPatch(msg.data);
              setHasLoadedCockpit(true);
              setInitialLoading(false);
            }
            if (Array.isArray(msg.points)) {
              const ts = Number(msg.timestamp || Math.floor(Date.now() / 1000));
              setChartsMap((prev) => {
                const next: ChartsMap = { ...prev };
                for (const r of msg.points) {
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
        const meRes = await apiGet<{ user?: any }>("/api/v1/auth/me", token);
        if (cancelled) return;
        setCurrentUser(meRes?.user || null);
        setAuthError("");
        connectLiveWs();
        // Safety net only if WS proxy blocks upgrade for >2.5s
        fallbackTimer = setTimeout(() => {
          if (!cancelled && !gotFirstFrame) {
            void refreshCockpit(token).catch(() => {});
          }
        }, 2500);
      } catch {
        if (!cancelled) {
          clearStoredToken();
          setToken("");
          setInitialLoading(false);
          setAuthError("Oturum doğrulanamadı. Lütfen yeniden giriş yapın.");
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [token, applyDtoPatch, refreshCockpit]);

  // Lazy-load ONLY the visited section / library sub-tab DTO
  useEffect(() => {
    if (!token) return;
    if (section === "cockpit") {
      return;
    }
    if (section === "journal" || section === "plants" || section === "gallery") {
      void refreshGrow(token).catch(() => {});
    } else if (section === "automation" || section === "dosing") {
      void refreshAutomation(token).catch(() => {});
    } else if (section === "local") {
      void refreshLocal(token).catch(() => {});
    } else if (section === "iot") {
      void refreshIoT(token).catch(() => {});
    } else if (section === "profiles") {
      void refreshProfiles(token).catch(() => {});
    } else if (section === "genetics") {
      void refreshPlantsCatalog(token).catch(() => {});
      void refreshProfiles(token).catch(() => {});
    } else if (section === "nutrients") {
      void refreshNutrientsCatalog(token).catch(() => {});
    }
  }, [
    token,
    section,
    refreshGrow,
    refreshAutomation,
    refreshLocal,
    refreshIoT,
    refreshPlantsCatalog,
    refreshNutrientsCatalog,
    refreshProfiles,
  ]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === "token") {
      const trimmed = tokenInput.trim();
      if (!trimmed) return;
      try {
        await apiGet("/api/v1/auth/me", trimmed);
        setStoredToken(trimmed);
        setInitialLoading(true);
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
      setInitialLoading(true);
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
      await refreshCockpit(token);
      showToast(`${target.name} ${!target.state ? "açıldı" : "kapatıldı"}.`);
    } catch (err: any) {
      showToast(err?.message || "Anahtar komutu gönderilemedi.");
    }
  };

  const handleEstop = async () => {
    if (!token) return;
    try {
      await apiPost("/api/v1/automation/estop", { turn_off_switches: true }, token);
      await Promise.all([
        refreshCockpit(token),
        section === "automation" ? refreshAutomation(token) : Promise.resolve(),
      ]);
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
      await refreshGrow(token);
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
      await refreshGrow(token);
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
      await refreshGrow(token);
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
      await refreshGrow(token);
      showToast(`${label} güncellendi.`);
    } catch (err: any) {
      showToast(err?.message || "Bitki güncellenemedi.");
    }
  };

  const handleArchivePlant = async (plantId: string) => {
    if (!token) return;
    try {
      await apiPost("/api/v1/tracking/plants/remove", { plant_id: plantId }, token);
      await refreshGrow(token);
      showToast("Bitki kalıcı olarak silindi.");
    } catch (err: any) {
      showToast(err?.message || "Bitki silinemedi.");
    }
  };

  const handleMovePlant = async (plantId: string, newSlot: string) => {
    if (!token) return;
    try {
      await apiPost("/api/v1/tracking/plants/move", { plant_id: plantId, slot: newSlot }, token);
      await refreshGrow(token);
      showToast(`Bitki konumu güncellendi: ${newSlot}`);
    } catch (err: any) {
      showToast(err?.message || "Bitki taşınamadı.");
    }
  };

  const handleAssignCornerSensor = async (corner: CornerSlot | "", deviceId: string) => {
    try {
      await apiPost("/api/v1/devices/corner", { device_id: deviceId, corner }, token);
      await Promise.all([refreshIoT(token), refreshCockpit(token)]);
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
    journal: {
      title: "Yetiştirme Günlüğü",
      subtitle: "Kronolojik kayıtlar, manuel ölçümler ve aktif döngü yönetimi",
    },
    plants: {
      title: "Bitkiler & Yerleşim",
      subtitle: "Çadır içi 4 köşe bitki konumları, genetik ve saksı takibi",
    },
    gallery: {
      title: "Fotoğraf Galerisi",
      subtitle: "Döngü ve bitki bazlı görsel arşiv",
    },
    automation: {
      title: "Otomasyon & Güvenlik",
      subtitle: "Otonom motor, ışık takvimi ve iklim histerezis kuralları",
    },
    dosing: {
      title: "Dozaj & Kalibrasyon",
      subtitle: "Motor HAT / EZO-PMP pompa kanalları, besin ataması ve 2 aşamalı kalibrasyon",
    },
    local: {
      title: "Yerel I²C Cihazları",
      subtitle: "Pi I²C veri yoluna doğrudan bağlı problar, pompalar ve yerel sensörler",
    },
    iot: {
      title: "Wi-Fi & Ağ IoT Cihazları",
      subtitle: "Shelly, Dreo, ACFreedom (Baymak), Tapo ve kameralar için tek merkezden ekleme ve entity kontrolü",
    },
    profiles: {
      title: "Yetiştirme Profilleri & Evre Planlayıcı",
      subtitle: "Evre ekleme/çıkarma, gün takvimi, iklim/VPD, pH/EC ve fotoperiyot hedef reçeteleri",
    },
    genetics: {
      title: "Cannabis Genetik Kataloğu",
      subtitle: "Breeder bazlı genetikler, büyüme süreleri, EC hassasiyeti ve profil eşleştirmeleri",
    },
    nutrients: {
      title: "Besin Kataloğu & Envanter",
      subtitle: "Üretici besin ürünleri, hazır besleme programları ve envanter yönetimi",
    },
    area: {
      title: "Alan Ayarları & Sistem Yedekleme",
      subtitle: "Yetiştirme alanı ölçüleri, yöntem, kurulum sihirbazı ve JSON yedekleme",
    },
    users: {
      title: "Kullanıcılar & Yetkiler (RBAC)",
      subtitle: "Admin, Operatör ve İzleyici hesapları ve erişim rolleri",
    },
  };

  if (initialLoading && !hasLoadedCockpit) {
    return (
      <div className="os-loading-screen">
        <div style={{ display: "grid", justifyItems: "center", gap: 12 }}>
          <Loader2 size={28} className="spin" style={{ color: "var(--accent-green)" }} />
          <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>GrowAsist OS yükleniyor...</div>
        </div>
      </div>
    );
  }

  const i2cBadgeCount = state.counts?.i2cEnrolled ?? state.i2cDevices.filter((d) => d.status === "enrolled").length;
  const iotBadgeCount = state.counts?.iotEnrolled ?? state.iotDevices.length;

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
                : item.id === "local"
                  ? i2cBadgeCount
                  : item.id === "iot"
                    ? iotBadgeCount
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
                {badge !== null && <span className="os-nav-badge">{badge}</span>}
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
              plantsCatalogLoadedRef.current = false;
              nutrientsCatalogLoadedRef.current = false;
              setHasLoadedCockpit(false);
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
              onQuickNote={() => navigate("journal")}
            />
          )}
          {(section === "journal" || section === "plants" || section === "gallery") && (
            <GrowView
              data={state}
              activeTab={section === "gallery" ? "photos" : section}
              onEnsureCatalogs={ensureCycleCatalogs}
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
                  await Promise.all([refreshGrow(token), refreshCockpit(token)]);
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
                  await Promise.all([refreshGrow(token), refreshCockpit(token)]);
                  showToast("Profil aktif döngüye bağlandı.");
                } catch (err: any) {
                  showToast(err?.message || "Profil döngüye bağlanamadı.");
                }
              }}
              onSelectStage={async (stage) => {
                try {
                  await apiPost("/api/v1/cultivations/stage", { stage }, token);
                  await Promise.all([refreshGrow(token), refreshCockpit(token)]);
                  showToast("Döngü aşaması güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Aşama değiştirilemedi.");
                }
              }}
              onFinishCycle={async () => {
                try {
                  await apiPost("/api/v1/cultivations/finish", {}, token);
                  await Promise.all([refreshGrow(token), refreshCockpit(token)]);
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
                  const canDose = !state.automationConfig?.faultLocked;
                  await apiPost(
                    "/api/v1/automation/config",
                    {
                      engine_enabled: next,
                      lighting_enabled: next,
                      climate_enabled: next,
                      ...(next ? (canDose ? { dosing_enabled: true } : {}) : { dosing_enabled: false }),
                    },
                    token
                  );
                  await Promise.all([refreshAutomation(token), refreshCockpit(token)]);
                  showToast(next ? "Otonom motor başlatıldı." : "Otonom motor durduruldu.");
                } catch (err: any) {
                  showToast(err?.message || "Otonom motor değiştirilemedi.");
                }
              }}
              onSaveAutomationConfig={async (payload) => {
                try {
                  await apiPost("/api/v1/automation/config", payload, token);
                  await Promise.all([refreshAutomation(token), refreshCockpit(token)]);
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
                  await refreshAutomation(token);
                  showToast("Kural durumu güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Kural güncellenemedi.");
                }
              }}
              />
          )}
          {section === "dosing" && (
            <DosingView
              data={state}
              onSaveAutomationConfig={async (payload) => {
                try {
                  await apiPost("/api/v1/automation/config", payload, token);
                  await Promise.all([refreshAutomation(token), refreshCockpit(token)]);
                  showToast("Dozaj otomasyon ayarları güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Ayarlar kaydedilemedi.");
                }
              }}
              onEvaluateNow={async () => {
                try {
                  await apiPost("/api/v1/automation/evaluate", {}, token);
                  await Promise.all([refreshAutomation(token), refreshCockpit(token)]);
                  showToast("Otonom dozaj değerlendirmesi çalıştırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "Değerlendirme başarısız.");
                }
              }}
              onLinkRtd={async (enabled) => {
                try {
                  await apiPost("/api/v1/i2c/link-rtd", { enabled }, token);
                  await refreshAutomation(token);
                  showToast(enabled ? "EZO RTD sıcaklık kompanzasyonu tüm problara bağlandı." : "RTD kompanzasyonu kaldırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "RTD kompanzasyonu güncellenemedi.");
                }
              }}
              onSaveChannelConfig={async (pump, payload) => {
                if (pump.address === undefined) {
                  showToast("Pompa adresi bulunamadı.");
                  return;
                }
                try {
                  await apiPost(
                    "/api/v1/dosing/channel-config",
                    { address: pump.address, channel: pump.channelId || "", ...payload },
                    token
                  );
                  await refreshAutomation(token);
                  if (payload.bottle_number !== undefined) {
                    showToast(payload.bottle_number === null
                      ? `${pump.name} şişe yuvasından kaldırıldı.`
                      : `Şişe #${payload.bottle_number} · ${pump.name} eşleştirildi.`);
                  } else {
                    showToast(`${pump.nutrientName} stok ve kota ayarları kaydedildi.`);
                  }
                } catch (err: any) {
                  showToast(err?.message || "Kanal ayarları kaydedilemedi.");
                }
              }}
              onDosePump={async (pump, ml) => {
                try {
                  if (pump.address !== undefined && pump.channelId) {
                    await apiPost(
                      "/api/v1/dosing/test",
                      { address: pump.address, channel: pump.channelId, seconds: 2, speed: 80, confirm: true, confirmed: true },
                      token
                    );
                    showToast(`${pump.name} 2 sn test edildi.`);
                  } else {
                    await apiPost("/api/v1/dosing/atlas", { pump_id: pump.id, volume_ml: ml, confirm: true, confirmed: true }, token);
                    showToast(`${pump.name} +${ml} mL dozajlandı.`);
                  }
                  await refreshAutomation(token);
                } catch (err: any) {
                  showToast(err?.message || "Pompa komutu başarısız.");
                }
              }}
              onAssignPumpFluid={async (pump, fluidId) => {
                if (pump.address === undefined) {
                  showToast("Motor kartı adresi bulunamadı.");
                  return;
                }
                try {
                  await apiPost(
                    "/api/v1/dosing/assign-fluid",
                    { address: pump.address, channel: pump.channelId || "", fluid_id: fluidId },
                    token
                  );
                  await refreshAutomation(token);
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
                    { address: pump.address, channel: pump.channelId, seconds, speed, confirm: true, confirmed: true },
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
                  await refreshAutomation(token);
                  showToast("Pompa kalibrasyonu kaydedildi.");
                } catch (err: any) {
                  showToast(err?.message || "Kalibrasyon kaydedilemedi.");
                }
              }}
              onNavigateLocal={() => navigate("local")}
              />
          )}
          {section === "local" && (
            <LocalDevicesView
              data={state}
              onDiscoverI2C={async () => {
                try {
                  await apiPost("/api/v1/i2c/discover", { automatic: false }, token);
                  await refreshLocal(token);
                  showToast("I²C veri yolu tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "I²C taraması başarısız.");
                }
              }}
              onEnrollI2C={async (candidateId, driver) => {
                try {
                  await apiPost("/api/v1/i2c/enroll", { candidate_id: candidateId, driver }, token);
                  await refreshLocal(token);
                  showToast("I²C cihazı sisteme eklendi.");
                } catch (err: any) {
                  showToast(err?.message || "I²C cihazı eklenemedi.");
                }
              }}
              onRemoveI2C={async (address) => {
                try {
                  await apiPost("/api/v1/i2c/remove", { address }, token);
                  await refreshLocal(token);
                  showToast("I²C cihazı kaldırıldı.");
                } catch (err: any) {
                  showToast(err?.message || "I²C cihazı kaldırılamadı.");
                }
              }}
              onCalibrateI2C={async (address, operation, value) => {
                try {
                  const payload: Record<string, any> = { address, operation, confirmed: true };
                  if (value !== undefined) payload.value = value;
                  const res: any = await apiPost("/api/v1/i2c/calibrate", payload, token);
                  await Promise.all([refreshLocal(token), refreshCockpit(token)]);
                  const calStat = res?.result?.calibration_status || "";
                  showToast(`Kalibrasyon tamamlandı (${operation})${calStat ? ` · ${calStat}` : ""}.`);
                } catch (err: any) {
                  showToast(err?.message || "Kalibrasyon başarısız.");
                }
              }}
              onTestMotorChannel={async (address, channelId, label) => {
                try {
                  await apiPost(
                    "/api/v1/dosing/test",
                    { address, channel: channelId, seconds: 2, speed: 80, confirm: true, confirmed: true },
                    token
                  );
                  await refreshLocal(token);
                  showToast(`${label} 2 sn test edildi.`);
                } catch (err: any) {
                  showToast(err?.message || "Motor testi başarısız.");
                }
              }}
              onStartPumpCalibration={async (address, channelId, seconds, speed, label, suctionHoseCm, dischargeHoseCm) => {
                try {
                  const res: any = await apiPost(
                    "/api/v1/dosing/calibration/start",
                    { address, channel: channelId, seconds, speed, suction_hose_cm: suctionHoseCm, discharge_hose_cm: dischargeHoseCm, confirm: true, confirmed: true },
                    token
                  );
                  showToast(`${label} ${seconds} sn çalıştırıldı. Ölçülen mL değerini girin.`);
                  return res?.result?.token || null;
                } catch (err: any) {
                  showToast(err?.message || "Akış kalibrasyonu başlatılamadı.");
                  return null;
                }
              }}
              onCompletePumpCalibration={async (runToken, volumeMl) => {
                try {
                  await apiPost(
                    "/api/v1/dosing/calibration/complete",
                    { token: runToken, volume_ml: volumeMl },
                    token
                  );
                  await Promise.all([refreshLocal(token), refreshAutomation(token)]);
                  showToast("Motor kanalı akış kalibrasyonu (mL/sn) kaydedildi.");
                } catch (err: any) {
                  showToast(err?.message || "Akış kalibrasyonu kaydedilemedi.");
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
                  await refreshIoT(token);
                  showToast("Yerel ağ tarandı.");
                } catch (err: any) {
                  showToast(err?.message || "Ağ taraması başarısız.");
                }
              }}
              onEnrollNetwork={async (candidateId, role) => {
                try {
                  await apiPost("/api/v1/network/enroll", { candidate_id: candidateId, role, confirm_identity: true }, token);
                  await refreshIoT(token);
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
                  await refreshIoT(token);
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
                  await refreshIoT(token);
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
                  await refreshIoT(token);
                  showToast("Cihaz entityleri güncellendi.");
                } catch (err: any) {
                  showToast(err?.message || "Cihaz taranamadı.");
                }
              }}
              onSwitchDevice={async (deviceId, channelId, on) => {
                try {
                  await apiPost("/api/v1/devices/switch", { device_id: deviceId, channel_id: channelId, on, confirmed: true }, token);
                  await refreshIoT(token);
                } catch (err: any) {
                  showToast(err?.message || "Anahtar komutu uygulanamadı.");
                }
              }}
              onControlDevice={async (deviceId, values) => {
                try {
                  await apiPost("/api/v1/devices/control", { device_id: deviceId, values }, token);
                  await refreshIoT(token);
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
          {section === "profiles" && (
            route.profileId ? (
              <ProfileEditorView
                isNew={route.profileId === "new"}
                profile={
                  route.profileId === "new"
                    ? undefined
                    : state.profiles.find((p) => p.id === route.profileId)
                }
                hasActiveCycle={state.hasActiveCycle}
                inventoryFluids={state.inventoryFluids}
                onBack={() => navigate("profiles")}
                onSave={async (profileId, values) => {
                  try {
                    await apiPost("/api/v1/grow-profiles", { profile_id: profileId, values }, token);
                    await Promise.all([
                      refreshProfiles(token),
                      state.hasActiveCycle ? refreshCockpit(token) : Promise.resolve(),
                    ]);
                    showToast(`"${values.name}" profili kaydedildi.`);
                  } catch (err: any) {
                    showToast(err?.message || "Profil kaydedilemedi.");
                    throw err;
                  }
                }}
                onApplyToCycle={async (id) => {
                  try {
                    await apiPost(
                      "/api/v1/cultivations/profile",
                      { cultivation_id: state.cycleId, grow_profile_id: id },
                      token
                    );
                    await Promise.all([refreshProfiles(token), refreshCockpit(token)]);
                    showToast("Profil aktif döngüye bağlandı.");
                  } catch (err: any) {
                    showToast(err?.message || "Profil döngüye bağlanamadı.");
                  }
                }}
              />
            ) : (
              <ProfilesView
                data={state}
                onNewProfile={() => navigate("profiles", "new")}
                onCreateFromTemplate={async (tpl) => {
                  try {
                    const newId = `prof_${Date.now()}`;
                    const { nextStages } = buildSmartStageRecipes(
                      tpl.stage_order,
                      tpl.stages,
                      state.inventoryFluids || []
                    );
                    await apiPost(
                      "/api/v1/grow-profiles",
                      {
                        profile_id: newId,
                        values: {
                          name: tpl.title,
                          description: tpl.subtitle,
                          profile_type: tpl.profile_type,
                          target_method: tpl.target_method,
                          automation_policy: tpl.automation_policy,
                          stage_order: tpl.stage_order,
                          stages: nextStages,
                        },
                      },
                      token
                    );
                    await refreshProfiles(token);
                    showToast(`"${tpl.title}" uzman programı ve besin reçeteleri oluşturuldu.`);
                  } catch (err: any) {
                    showToast(err?.message || "Şablon oluşturulamadı.");
                  }
                }}
                onEditProfile={(profileId) => navigate("profiles", encodeURIComponent(profileId))}
                onDuplicateProfile={async (prof) => {
                  try {
                    const copyId = `prof_${Date.now()}`;
                    const copyName = `${prof.name} (Kopya)`;
                    await apiPost(
                      "/api/v1/grow-profiles",
                      {
                        profile_id: copyId,
                        values: {
                          name: copyName,
                          description: prof.raw?.description || "",
                          profile_type: prof.raw?.profile_type || "photoperiod",
                          target_method: prof.raw?.target_method || "RDWC",
                          automation_policy: prof.raw?.automation_policy || {},
                          stage_order: prof.raw?.stage_order || [],
                          stages: prof.raw?.stages || prof.stages || {},
                        },
                      },
                      token
                    );
                    await refreshProfiles(token);
                    showToast(`"${copyName}" oluşturuldu.`);
                  } catch (err: any) {
                    showToast(err?.message || "Profil kopyalanamadı.");
                  }
                }}
                onDeleteProfile={async (id) => {
                  try {
                    await apiPost("/api/v1/grow-profiles/remove", { profile_id: id }, token);
                    await refreshProfiles(token);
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
                    await Promise.all([refreshProfiles(token), refreshCockpit(token)]);
                    showToast("Profil aktif döngüye bağlandı.");
                  } catch (err: any) {
                    showToast(err?.message || "Profil döngüye bağlanamadı.");
                  }
                }}
              />
            )
          )}
          {section === "genetics" && (
            route.cultivarId ? (
              <GeneticDetailView
                cultivar={state.genetics.find((g) => g.id === route.cultivarId) || null}
                data={state}
                onBack={() => navigate("genetics")}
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
                    await refreshPlantsCatalog(token, true);
                    showToast(`"${cultivar.name}" genetik detayları kaydedildi.`);
                    navigate("genetics");
                  } catch (err: any) {
                    showToast(err?.message || "Genetik detayları kaydedilemedi.");
                  }
                }}
                onApplyProfileToCycle={async (id) => {
                  try {
                    await apiPost(
                      "/api/v1/cultivations/profile",
                      { cultivation_id: state.cycleId, grow_profile_id: id },
                      token
                    );
                    await Promise.all([refreshProfiles(token), refreshCockpit(token)]);
                    showToast("Profil aktif döngüye bağlandı.");
                  } catch (err: any) {
                    showToast(err?.message || "Profil döngüye bağlanamadı.");
                  }
                }}
              />
            ) : (
              <GeneticsView
                data={state}
                onOpenCultivar={(id) => navigate("genetics", encodeURIComponent(id))}
              />
            )
          )}
          {section === "nutrients" && (
            route.nutrientId ? (
              <NutrientDetailView
                nutrient={state.nutrients.find((n) => n.id === route.nutrientId) || null}
                data={state}
                onBack={() => navigate("nutrients")}
                onToggleNutrientInventory={async (id) => {
                  try {
                    const owned = state.nutrients.find((n) => n.id === id)?.inInventory;
                    if (owned) {
                      await apiPost("/api/v1/nutrients/inventory/remove", { catalog_id: id, id }, token);
                      await refreshNutrientsCatalog(token, true);
                      showToast("Ürün envanterden çıkarıldı.");
                    } else {
                      await apiPost("/api/v1/nutrients/catalog/add", { catalog_id: id, product_id: id }, token);
                      await refreshNutrientsCatalog(token, true);
                      showToast("Ürün envantere eklendi.");
                    }
                  } catch (err: any) {
                    showToast(err?.message || "Besin envanteri güncellenemedi.");
                  }
                }}
                onSaveLabProfile={async (nutrientId, lab) => {
                  try {
                    await apiPost("/api/v1/nutrients/lab", { nutrient_id: nutrientId, lab }, token);
                    await refreshNutrientsCatalog(token, true);
                    showToast("Laboratuvar besin profili kaydedildi.");
                  } catch (err: any) {
                    showToast(err?.message || "Lab profili kaydedilemedi.");
                  }
                }}
              />
            ) : (
              <NutrientsView
                data={state}
                activeTab={route.nutrientsTab}
                onTabChange={(t) => navigate("nutrients", t === "catalog" ? undefined : t)}
                onOpenNutrient={(id) => navigate("nutrients", `product/${encodeURIComponent(id)}`)}
              onToggleNutrientInventory={async (id) => {
                try {
                  const owned = state.nutrients.find((n) => n.id === id)?.inInventory;
                  if (owned) {
                    await apiPost("/api/v1/nutrients/inventory/remove", { catalog_id: id, id }, token);
                    await refreshNutrientsCatalog(token, true);
                    showToast("Ürün envanterden çıkarıldı.");
                  } else {
                    await apiPost("/api/v1/nutrients/catalog/add", { catalog_id: id, product_id: id }, token);
                    await refreshNutrientsCatalog(token, true);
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
                  await refreshNutrientsCatalog(token, true);
                  const addedCount = Array.isArray(res?.result?.added)
                    ? res.result.added.length
                    : Array.isArray(res?.added)
                      ? res.added.length
                      : 0;
                  showToast(
                    addedCount > 0
                      ? `Programdan ${addedCount} yeni ürün envantere eklendi.`
                      : "Programdaki tüm ürünler zaten envanterinizde."
                  );
                } catch (err: any) {
                  showToast(err?.message || "Besin programı eklenemedi.");
                }
              }}
              />
            )
          )}
          {section === "area" && (
            <AreaSettingsView
              data={state}
              token={token}
              onOpenOnboarding={() => setOnboardingOpen(true)}
              onUpdateArea={async (areaPayload) => {
                try {
                  await apiPost("/api/v1/settings/growing-area", areaPayload, token);
                  await refreshCockpit(token);
                  showToast("Alan ölçüleri ve tank çalışma hacmi kaydedildi.");
                } catch (err: any) {
                  showToast(err?.message || "Alan ayarları kaydedilemedi.");
                }
              }}
              onExportBackup={() => {
                const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `growasist-backup-${Date.now()}.json`;
                a.click();
                showToast("JSON yedek dosyası indirildi.");
              }}
              onShowToast={showToast}
            />
          )}
          {section === "users" && (
            <UsersView token={token} currentUser={currentUser} />
          )}
        </div>
      </main>

      <OnboardingModal
        open={onboardingOpen}
        data={state}
        onClose={() => setOnboardingOpen(false)}
        onSaveArea={async (areaName) => {
          await apiPost("/api/v1/settings/growing-area", { name: areaName }, token).catch(() => {});
          await refreshCockpit(token);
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
