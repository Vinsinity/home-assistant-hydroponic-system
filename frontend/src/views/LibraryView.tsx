import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, ExternalLink, FlaskConical, Leaf, Pencil, Plus, Search, Settings, Shield, Sliders, Trash2, UserPlus } from "lucide-react";
import type { GeneticItem, GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

const STAGE_LABELS: Array<{ key: string; label: string }> = [
  { key: "germination", label: "Çimlenme" },
  { key: "early_veg", label: "Erken Veg" },
  { key: "veg", label: "Veg" },
  { key: "bloom", label: "Çiçeklenme (Bloom)" },
];

interface Props {
  data: GrowOsState;
  token?: string;
  currentUser?: { id: string; username: string; display_name: string; role: "admin" | "operator" | "viewer" } | null;
  activeTab: "genetics" | "nutrients" | "profiles" | "area";
  onTabChange: (tab: "genetics" | "nutrients" | "profiles" | "area") => void;
  onOpenOnboarding: () => void;
  onToggleNutrientInventory: (id: string) => void;
  onAddNutrientProgram: (programId: string, scope: "core" | "complete") => void;
  onCreateProfile: (payload: {
    name: string;
    day_temperature: number;
    night_temperature: number;
    humidity: number;
    vpd: number;
    ph_min: number;
    ph_max: number;
    ec_min: number;
    ec_max: number;
  }) => void;
  onUpdateProfile: (profileId: string, values: Record<string, any>) => void;
  onSaveCultivar: (cultivar: Record<string, any>) => void;
  onDeleteProfile: (id: string) => void;
  onApplyProfileToCycle: (id: string) => void;
  onUpdateArea: (name: string, dimensions: string, method: string) => void;
  onExportBackup: () => void;
}

export function LibraryView({
  data,
  token = "",
  currentUser = null,
  activeTab,
  onTabChange,
  onOpenOnboarding,
  onToggleNutrientInventory,
  onAddNutrientProgram,
  onCreateProfile,
  onUpdateProfile,
  onSaveCultivar,
  onDeleteProfile,
  onApplyProfileToCycle,
  onUpdateArea,
  onExportBackup,
}: Props) {
  const tab = activeTab;
  const setTab = onTabChange;
  const [query, setQuery] = useState("");
  const [breederFilter, setBreederFilter] = useState("all");
  const [growthFilter, setGrowthFilter] = useState("all");
  const [brandFilter, setBrandFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [inventoryOnly, setInventoryOnly] = useState(false);
  const [nutrientMode, setNutrientMode] = useState<"products" | "programs">("products");
  const [expandedBreeders, setExpandedBreeders] = useState<Record<string, boolean>>({});
  const [expandedBrands, setExpandedBrands] = useState<Record<string, boolean>>({});
  const [expandedProgBrands, setExpandedProgBrands] = useState<Record<string, boolean>>({});
  const [editCultivar, setEditCultivar] = useState<GeneticItem | null>(null);
  const [cGrowthType, setCGrowthType] = useState("photoperiod");
  const [cDominance, setCDominance] = useState("");
  const [cEcSens, setCEcSens] = useState<"low" | "medium" | "high">("medium");
  const [cStretch, setCStretch] = useState<"low" | "medium" | "high">("medium");
  const [cAutoStage, setCAutoStage] = useState(false);
  const [cVegDays, setCVegDays] = useState("28");
  const [cFlowerDays, setCFlowerDays] = useState("56");
  const [cTotalDays, setCTotalDays] = useState("90");
  const [users, setUsers] = useState<Array<{ id: string; username: string; display_name: string; role: string; active: boolean }>>([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [uId, setUId] = useState("");
  const [uUsername, setUUsername] = useState("");
  const [uDisplayName, setUDisplayName] = useState("");
  const [uRole, setURole] = useState<"admin" | "operator" | "viewer">("viewer");
  const [uPassword, setUPassword] = useState("");
  const [uActive, setUActive] = useState(true);
  const [userError, setUserError] = useState("");

  useEffect(() => {
    if (tab !== "area" || !token || currentUser?.role !== "admin") return;
    fetch("/api/v1/users", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.users)) setUsers(d.users);
      })
      .catch(() => {});
  }, [tab, token, currentUser?.role]);

  async function saveUserForm() {
    setUserError("");
    try {
      const res = await fetch("/api/v1/users/save", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          id: uId || undefined,
          username: uUsername.trim(),
          display_name: uDisplayName.trim() || uUsername.trim(),
          role: uRole,
          password: uPassword,
          active: uActive,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || "Kullanıcı kaydedilemedi");
      if (Array.isArray(payload?.result?.users)) setUsers(payload.result.users);
      setUserModalOpen(false);
    } catch (err: any) {
      setUserError(err?.message || "Kullanıcı kaydedilemedi");
    }
  }

  async function removeUser(id: string) {
    try {
      const res = await fetch("/api/v1/users/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || "Kullanıcı silinemedi");
      if (Array.isArray(payload?.result?.users)) setUsers(payload.result.users);
    } catch (err: any) {
      setUserError(err?.message || "Kullanıcı silinemedi");
    }
  }
  const [cProfileId, setCProfileId] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [areaEditOpen, setAreaEditOpen] = useState(false);

  const openCultivarModal = (g: GeneticItem) => {
    setEditCultivar(g);
    setCGrowthType(g.type === "Autoflower" ? "autoflower" : "photoperiod");
    setCDominance(g.dominance || "");
    setCEcSens(g.ecSensitivity || "medium");
    setCStretch(g.stretchFactor || "medium");
    setCAutoStage(g.autoStageProgression ?? g.type === "Autoflower");
    setCVegDays(String(g.vegDays ?? (g.type === "Autoflower" ? 14 : 28)));
    setCFlowerDays(String(g.floweringDays ?? (g.type === "Autoflower" ? 45 : 56)));
    setCTotalDays(String(g.totalDays ?? (g.type === "Autoflower" ? 75 : 90)));
    setCProfileId(g.recommendedProfileId || "");
    setCNotes(g.notes || "");
  };
  const [aName, setAName] = useState(data.areaName);
  const [aDim, setADim] = useState(data.dimensions);
  const [aMethod, setAMethod] = useState(data.method);

  const [newProfOpen, setNewProfOpen] = useState(false);
  const [profName, setProfName] = useState("Cannabis · Özel RDWC");
  const [profDayTemp, setProfDayTemp] = useState("25.0");
  const [profNightTemp, setProfNightTemp] = useState("20.5");
  const [profRh, setProfRh] = useState("58");
  const [profVpd, setProfVpd] = useState("1.25");
  const [profPhMin, setProfPhMin] = useState("5.6");
  const [profPhMax, setProfPhMax] = useState("6.1");
  const [profEcMin, setProfEcMin] = useState("1.6");
  const [profEcMax, setProfEcMax] = useState("2.1");

  const [editProfId, setEditProfId] = useState<string | null>(null);
  const [editProfName, setEditProfName] = useState("");
  const [editStages, setEditStages] = useState<Record<string, Record<string, any>>>({});
  const [editStageKey, setEditStageKey] = useState<string>("veg");

  const openEditProfile = (prof: GrowOsState["profiles"][number]) => {
    const rawStages = (prof.raw?.stages || {}) as Record<string, Record<string, any>>;
    const cloned: Record<string, Record<string, any>> = {};
    for (const s of STAGE_LABELS) {
      const src = rawStages[s.key] || {};
      cloned[s.key] = {
        enabled: src.enabled ?? true,
        day_temperature: src.day_temperature ?? 25.0,
        night_temperature: src.night_temperature ?? 20.5,
        humidity: src.humidity ?? 58,
        vpd: src.vpd ?? 1.2,
        ph_min: src.ph_min ?? 5.6,
        ph_max: src.ph_max ?? 6.1,
        ec_min: src.ec_min ?? 1.4,
        ec_max: src.ec_max ?? 2.0,
        water_temperature: src.water_temperature ?? 19.5,
        photoperiod: src.photoperiod ?? (s.key === "bloom" ? 12 : 18),
        days: src.days ?? (s.key === "bloom" ? 56 : s.key === "veg" ? 21 : s.key === "early_veg" ? 14 : 7),
      };
    }
    setEditProfId(prof.id);
    setEditProfName(prof.name);
    setEditStages(cloned);
    setEditStageKey("veg");
  };

  const updateStageField = (field: string, value: number) => {
    setEditStages((prev) => ({
      ...prev,
      [editStageKey]: {
        ...(prev[editStageKey] || {}),
        [field]: value,
      },
    }));
  };

  const CATEGORY_LABELS: Record<string, string> = {
    base: "Temel Besin",
    booster: "Güçlendirici",
    supplement: "Takviye",
    biostimulant: "Biyostimülan",
    ph: "pH Düzenleyici",
    cleaner: "Temizleyici / Flush",
    conditioner: "Kök / Su Düzenleyici",
    other: "Diğer",
    base_nutrient: "Temel Besin",
    additive: "Katkı / Takviye",
    pk_booster: "PK Güçlendirici",
    bloom_booster: "Çiçeklenme Güçlendirici",
    root_booster: "Kök Güçlendirici",
    calmag: "Cal-Mag",
    ph_adjuster: "pH Düzenleyici",
    flush: "Flush / Temizleyici",
  };
  const PHASE_LABELS: Record<string, string> = {
    all: "Tüm Evreler",
    germination: "Çimlenme",
    early_veg: "Erken Veg",
    veg: "Veg",
    bloom: "Bloom",
    harvest: "Hasat / Flush",
  };
  const MEDIUM_LABELS: Record<string, string> = {
    all: "Tüm Ortamlar",
    "hydro/coco": "Hydro / Coco",
    hydro: "Hydro / RDWC",
    coco: "Coco",
    soil: "Toprak",
  };
  const formatCategory = (cat: string) => CATEGORY_LABELS[cat] || cat;

  const breederCounts = data.genetics.reduce<Record<string, number>>((acc, g) => {
    acc[g.breeder] = (acc[g.breeder] || 0) + 1;
    return acc;
  }, {});
  const breeders = Object.keys(breederCounts).sort((a, b) => a.localeCompare(b, "tr"));

  const brandCounts = data.nutrients.reduce<Record<string, number>>((acc, n) => {
    acc[n.brand] = (acc[n.brand] || 0) + 1;
    return acc;
  }, {});
  const brands = Object.keys(brandCounts).sort((a, b) => a.localeCompare(b, "tr"));
  const categories = Array.from(new Set(data.nutrients.map((n) => n.category))).sort((a, b) =>
    formatCategory(a).localeCompare(formatCategory(b), "tr")
  );
  const inInventoryCount = data.nutrients.filter((n) => n.inInventory).length;

  const qLower = query.trim().toLowerCase();
  const filteredGenetics = data.genetics.filter((g) => {
    if (breederFilter !== "all" && g.breeder !== breederFilter) return false;
    if (growthFilter !== "all" && g.type !== growthFilter) return false;
    if (!qLower) return true;
    return g.name.toLowerCase().includes(qLower) || g.breeder.toLowerCase().includes(qLower);
  });
  const filteredNutrients = data.nutrients.filter((n) => {
    if (brandFilter !== "all" && n.brand !== brandFilter) return false;
    if (categoryFilter !== "all" && n.category !== categoryFilter) return false;
    if (phaseFilter !== "all" && (n.phase || "all") !== phaseFilter) return false;
    if (inventoryOnly && !n.inInventory) return false;
    if (!qLower) return true;
    return (
      n.name.toLowerCase().includes(qLower) ||
      n.brand.toLowerCase().includes(qLower) ||
      (n.line || "").toLowerCase().includes(qLower) ||
      formatCategory(n.category).toLowerCase().includes(qLower) ||
      (PHASE_LABELS[n.phase || "all"] || "").toLowerCase().includes(qLower)
    );
  });

  const nutrientsByBrand = filteredNutrients.reduce<Record<string, typeof filteredNutrients>>((acc, item) => {
    (acc[item.brand] ||= []).push(item);
    return acc;
  }, {});

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="subtabs">
        <button className={`subtab ${tab === "genetics" ? "active" : ""}`} onClick={() => setTab("genetics")}>
          <Leaf size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Bitki &amp; Genetik ({data.genetics.length})
        </button>
        <button className={`subtab ${tab === "nutrients" ? "active" : ""}`} onClick={() => setTab("nutrients")}>
          <FlaskConical size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Besin Kataloğu ({data.nutrients.length})
        </button>
        <button className={`subtab ${tab === "profiles" ? "active" : ""}`} onClick={() => setTab("profiles")}>
          <Sliders size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Yetiştirme Profilleri ({data.profiles.length})
        </button>
        <button className={`subtab ${tab === "area" ? "active" : ""}`} onClick={() => setTab("area")}>
          <Settings size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Alan &amp; Sistem Ayarları
        </button>
      </div>

      {(tab === "genetics" || tab === "nutrients") && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: 12, top: 12, color: "var(--text-muted)" }}
            />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder={tab === "genetics" ? "Genetik veya breeder ara..." : "Besin ürünü, seri veya marka ara..."}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {tab === "genetics" && (
            <>
              <select
                className="input"
                style={{ width: "auto", minWidth: 190 }}
                value={breederFilter}
                onChange={(e) => setBreederFilter(e.target.value)}
              >
                <option value="all">Tüm Breeder'lar ({breeders.length})</option>
                {breeders.map((b) => (
                  <option key={b} value={b}>
                    {b} ({breederCounts[b]})
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ width: "auto", minWidth: 150 }}
                value={growthFilter}
                onChange={(e) => setGrowthFilter(e.target.value)}
              >
                <option value="all">Tüm Tipler</option>
                <option value="Photoperiod">Photoperiod</option>
                <option value="Autoflower">Autoflower</option>
              </select>
            </>
          )}
          {tab === "nutrients" && (
            <>
              <select
                className="input"
                style={{ width: "auto", minWidth: 190 }}
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
              >
                <option value="all">Tüm Markalar ({brands.length})</option>
                {brands.map((b) => (
                  <option key={b} value={b}>
                    {b} ({brandCounts[b]})
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ width: "auto", minWidth: 170 }}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">Tüm Kategoriler</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ width: "auto", minWidth: 175 }}
                value={phaseFilter}
                onChange={(e) => setPhaseFilter(e.target.value)}
              >
                <option value="all">Tüm Kullanım Dönemleri</option>
                <option value="germination">Çimlenme</option>
                <option value="early_veg">Erken Veg</option>
                <option value="veg">Veg (Büyüme)</option>
                <option value="bloom">Bloom (Çiçeklenme)</option>
                <option value="harvest">Hasat / Flush</option>
              </select>
              <button
                className={`btn btn-sm ${inventoryOnly ? "btn-primary" : ""}`}
                onClick={() => setInventoryOnly((v) => !v)}
              >
                Envanterim ({inInventoryCount})
              </button>
            </>
          )}
        </div>
      )}

      {tab === "genetics" && (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
            <div>
              <h3>Cannabis Genetik Kataloğu</h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Markalara göre gruplu — açmak için markaya tıklayın, EC hassasiyeti, süre ve profil eşleştirmek için Detay &amp; Profil kullanın.
              </div>
            </div>
            <span className="pill ok">
              {filteredGenetics.length} / {data.genetics.length} Genetik
            </span>
          </div>
          {filteredGenetics.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Eşleşen genetik bulunamadı.</p>
          ) : (
            (() => {
              const byBreeder = filteredGenetics.reduce<Record<string, GeneticItem[]>>((acc, item) => {
                (acc[item.breeder] ||= []).push(item);
                return acc;
              }, {});
              const autoExpand = Boolean(qLower || breederFilter !== "all");
              return Object.entries(byBreeder).map(([breeder, items]) => {
                const isOpen = autoExpand || Boolean(expandedBreeders[breeder]);
                const photoCnt = items.filter((i) => i.type === "Photoperiod").length;
                const autoCnt = items.filter((i) => i.type === "Autoflower").length;
                return (
                  <div
                    key={breeder}
                    style={{
                      marginTop: 10,
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 10,
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBreeders((prev) => ({ ...prev, [breeder]: !isOpen }))
                      }
                      style={{
                        width: "100%",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 14px",
                        background: "rgba(255,255,255,0.03)",
                        border: "none",
                        color: "var(--text-primary)",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                        {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        {breeder}
                      </span>
                      <span style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                        {photoCnt > 0 && <span className="pill info">{photoCnt} Photo</span>}
                        {autoCnt > 0 && <span className="pill ok">{autoCnt} Auto</span>}
                        <span className="pill">{items.length} Genetik</span>
                      </span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: "4px 12px 10px" }}>
                        {items.map((g) => {
                          const linkedProf = data.profiles.find((pr) => pr.id === g.recommendedProfileId);
                          return (
                            <div key={g.id} className="list-row">
                              <div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <strong>{g.name}</strong>
                                  <span className={`pill ${g.type === "Autoflower" ? "ok" : "info"}`}>
                                    {g.type}
                                  </span>
                                  {g.dominance && <span className="pill">{g.dominance}</span>}
                                  <span className={`pill ${g.ecSensitivity === "low" ? "warn" : g.ecSensitivity === "high" ? "ok" : ""}`}>
                                    EC: {g.ecSensitivity === "low" ? "Hassas" : g.ecSensitivity === "high" ? "Yüksek" : "Orta"}
                                  </span>
                                  {g.autoStageProgression && <span className="pill info">Oto-Evre</span>}
                                  {g.inUse && <span className="pill ok">Aktif Döngüde</span>}
                                </div>
                                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                                  Veg {g.vegDays ?? "—"}g · Çiçeklenme {g.floweringDays ?? "—"}g · Toplam {g.totalDays ?? "—"}g
                                  {g.stretchFactor ? ` · Stretch: ${g.stretchFactor === "low" ? "Düşük" : g.stretchFactor === "high" ? "Yüksek" : "Orta"}` : ""}
                                  {linkedProf ? ` · Profil: ${linkedProf.name}` : ""}
                                </div>
                              </div>
                              <button className="btn btn-sm" onClick={() => openCultivarModal(g)}>
                                <Pencil size={12} /> Detay &amp; Profil
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              });
            })()
          )}
        </div>
      )}

      {tab === "nutrients" && (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3>Üretici Besin Kataloğu &amp; Envanterim</h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {nutrientMode === "products"
                  ? "Markalara, besin türlerine ve kullanım dönemlerine göre gruplu — açmak için markaya tıklayın."
                  : "Markaların hazır besleme programları — tek tıkla temel veya tam ürün setini envantere ekleyin."}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                className={`btn btn-sm ${nutrientMode === "products" ? "btn-primary" : ""}`}
                onClick={() => setNutrientMode("products")}
              >
                Ürünler ({filteredNutrients.length})
              </button>
              <button
                className={`btn btn-sm ${nutrientMode === "programs" ? "btn-primary" : ""}`}
                onClick={() => setNutrientMode("programs")}
              >
                Besleme Programları ({data.nutrientPrograms.length})
              </button>
              <span className="pill ok">{inInventoryCount} Envanterde</span>
            </div>
          </div>
          {nutrientMode === "programs" ? (
            (() => {
              const filteredProgs = data.nutrientPrograms.filter((pr) => {
                if (brandFilter !== "all" && pr.brand !== brandFilter) return false;
                if (!qLower) return true;
                return (
                  pr.name.toLowerCase().includes(qLower) ||
                  pr.brand.toLowerCase().includes(qLower) ||
                  pr.line.toLowerCase().includes(qLower) ||
                  pr.coreProductNames.some((n) => n.toLowerCase().includes(qLower))
                );
              });
              if (filteredProgs.length === 0) {
                return <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Eşleşen besleme programı bulunamadı.</p>;
              }
              const progsByBrand = filteredProgs.reduce<Record<string, typeof filteredProgs>>((acc, p) => {
                (acc[p.brand] ||= []).push(p);
                return acc;
              }, {});
              const autoExpandProg = Boolean(qLower || brandFilter !== "all");
              return Object.entries(progsByBrand).map(([brand, progs]) => {
                const isOpen = autoExpandProg || Boolean(expandedProgBrands[brand]);
                return (
                  <div
                    key={brand}
                    style={{
                      marginTop: 10,
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 10,
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedProgBrands((prev) => ({ ...prev, [brand]: !isOpen }))
                      }
                      style={{
                        width: "100%",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 14px",
                        background: "rgba(255,255,255,0.03)",
                        border: "none",
                        color: "var(--text-primary)",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, color: "var(--accent-green)" }}>
                        {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        {brand}
                      </span>
                      <span className="pill info">{progs.length} program</span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: "6px 12px 12px" }}>
                        {progs.map((pr) => (
                          <div key={pr.id} className="list-row" style={{ alignItems: "flex-start", gap: 12 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <strong>{pr.name}</strong>
                                <span className="pill info">
                                  {pr.mediumClass === "hydro_coco"
                                    ? "Hydro / Coco"
                                    : pr.mediumClass === "soil"
                                      ? "Toprak"
                                      : pr.mediumClass}
                                </span>
                                {pr.line && <span className="pill">{pr.line}</span>}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                                <strong>Temel Set ({pr.coreProductNames.length}):</strong>{" "}
                                {pr.coreProductNames.join(", ") || "—"}
                              </div>
                              {pr.optionalProductNames.length > 0 && (
                                <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
                                  <strong>Ek / Takviye ({pr.optionalProductNames.length}):</strong>{" "}
                                  {pr.optionalProductNames.join(", ")}
                                </div>
                              )}
                            </div>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button
                                className="btn btn-sm"
                                onClick={() => onAddNutrientProgram(pr.id, "core")}
                              >
                                <Plus size={12} /> Temel Seti Ekle
                              </button>
                              {pr.optionalProductIds.length > 0 && (
                                <button
                                  className="btn btn-sm btn-primary"
                                  onClick={() => onAddNutrientProgram(pr.id, "complete")}
                                >
                                  <Plus size={12} /> Tam Seti Ekle
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              });
            })()
          ) : filteredNutrients.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Eşleşen besin ürünü bulunamadı.</p>
          ) : (
            (() => {
              const autoExpand = Boolean(
                qLower ||
                  brandFilter !== "all" ||
                  categoryFilter !== "all" ||
                  phaseFilter !== "all" ||
                  inventoryOnly
              );
              return Object.entries(nutrientsByBrand).map(([brand, items]) => {
                const isOpen = autoExpand || Boolean(expandedBrands[brand]);
                const brandInv = items.filter((i) => i.inInventory).length;
                const byCategory = items.reduce<Record<string, typeof items>>((acc, item) => {
                  (acc[item.category] ||= []).push(item);
                  return acc;
                }, {});
                const catOrder = Object.keys(byCategory).sort((a, b) =>
                  formatCategory(a).localeCompare(formatCategory(b), "tr")
                );
                return (
                  <div
                    key={brand}
                    style={{
                      marginTop: 10,
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 10,
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBrands((prev) => ({ ...prev, [brand]: !isOpen }))
                      }
                      style={{
                        width: "100%",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        padding: "10px 14px",
                        background: "rgba(255,255,255,0.03)",
                        border: "none",
                        color: "var(--text-primary)",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, color: "var(--accent-green)" }}>
                        {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        {brand}
                      </span>
                      <span style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                        {catOrder.slice(0, 4).map((c) => (
                          <span key={c} className="pill">
                            {formatCategory(c)} {byCategory[c].length}
                          </span>
                        ))}
                        {brandInv > 0 && <span className="pill ok">{brandInv} envanterde</span>}
                        <span className="pill info">{items.length} ürün</span>
                      </span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: "6px 12px 12px" }}>
                        {catOrder.map((cat) => (
                          <div key={cat} style={{ marginTop: 8 }}>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                padding: "4px 8px",
                                borderRadius: 6,
                                background: "rgba(52, 211, 153, 0.07)",
                                borderLeft: "3px solid var(--accent-green)",
                                marginBottom: 4,
                              }}
                            >
                              <strong style={{ fontSize: 12, color: "var(--text-primary)" }}>
                                {formatCategory(cat)}
                              </strong>
                              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                {byCategory[cat].length} ürün
                              </span>
                            </div>
                            {byCategory[cat].map((n) => {
                              const phaseLabel = PHASE_LABELS[n.phase || "all"] || n.phase || "Tüm Evreler";
                              const metaParts = [
                                n.line,
                                n.medium ? MEDIUM_LABELS[n.medium] || n.medium : "",
                                n.npk ? `NPK ${n.npk}` : "",
                                n.form === "liquid" ? "Sıvı" : n.form === "powder" ? "Toz" : n.form || "",
                              ].filter(Boolean);
                              return (
                                <div key={n.id} className="list-row">
                                  <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                      <strong>{n.name}</strong>
                                      <span className={`pill ${n.phase === "bloom" ? "warn" : n.phase === "veg" || n.phase === "early_veg" ? "ok" : "info"}`}>
                                        {phaseLabel}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                                      {metaParts.join(" · ")}
                                    </div>
                                    {n.description && (
                                      <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
                                        {n.description}
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    className={`btn btn-sm ${n.inInventory ? "btn-primary" : ""}`}
                                    onClick={() => onToggleNutrientInventory(n.id)}
                                    title={n.inInventory ? "Envanterden çıkarmak için tıklayın" : "Envantere ekle"}
                                  >
                                    {n.inInventory ? "Envanterde ✓ · Çıkar" : <><Plus size={12} /> Envantere Ekle</>}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              });
            })()
          )}
        </div>
      )}

      {tab === "profiles" && (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
            <h3>Cannabis Yetiştirme Profilleri</h3>
            <button className="btn btn-sm btn-primary" onClick={() => setNewProfOpen(true)}>
              <Plus size={13} /> Yeni Profil Oluştur
            </button>
          </div>
          {data.profiles.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Henüz kayıtlı profil yok.</p>
          ) : (
            data.profiles.map((prof) => (
              <div key={prof.id} className="list-row">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>{prof.name}</strong>
                    {prof.inUse && <span className="pill ok">Aktif Döngüde</span>}
                  </div>
                  <div style={{ display: "grid", gap: 2, fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {prof.method.split(/\s*\|\s*/).map((line, idx) => (
                      <div key={idx}>{line}</div>
                    ))}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="btn btn-sm" onClick={() => openEditProfile(prof)}>
                    <Pencil size={12} /> Düzenle
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ color: "var(--accent-red)" }}
                    onClick={() => {
                      if (window.confirm(`"${prof.name}" profilini silmek istiyor musunuz?`)) {
                        onDeleteProfile(prof.id);
                      }
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "area" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <div className="card-head">
              <h3>Alan Konfigürasyonu &amp; Sistem Yedekleme</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn btn-sm" onClick={() => setAreaEditOpen(true)}>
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

          <div className="card">
            <div className="card-head">
              <h3>
                <Shield size={16} /> Kullanıcılar &amp; Yetkiler (RBAC)
              </h3>
              {currentUser?.role === "admin" && (
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setUId("");
                    setUUsername("");
                    setUDisplayName("");
                    setURole("viewer");
                    setUPassword("");
                    setUActive(true);
                    setUserError("");
                    setUserModalOpen(true);
                  }}
                >
                  <UserPlus size={12} /> Kullanıcı Ekle
                </button>
              )}
            </div>
            {currentUser?.role !== "admin" ? (
              <div className="muted" style={{ fontSize: 12.5 }}>
                Kullanıcı ve rol yönetimi yalnızca <strong>Admin</strong> yetkisine sahip hesaplar tarafından yapılabilir.
              </div>
            ) : users.length === 0 ? (
              <div className="muted" style={{ fontSize: 12.5 }}>Kullanıcı listesi yükleniyor...</div>
            ) : (
              <div className="list-rows">
                {users.map((u) => (
                  <div key={u.id} className="list-row">
                    <div>
                      <strong style={{ fontSize: 13 }}>{u.display_name}</strong>{" "}
                      <span className="muted" style={{ fontSize: 11.5 }}>@{u.username}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`pill ${u.role === "admin" ? "ok" : u.role === "operator" ? "info" : "warn"}`}>
                        {u.role === "admin" ? "Admin (Tam Yetki)" : u.role === "operator" ? "Operatör" : "İzleyici (Salt Okunur)"}
                      </span>
                      {!u.active && <span className="pill danger">Pasif</span>}
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setUId(u.id);
                          setUUsername(u.username);
                          setUDisplayName(u.display_name);
                          setURole((u.role as "admin" | "operator" | "viewer") || "viewer");
                          setUPassword("");
                          setUActive(u.active);
                          setUserError("");
                          setUserModalOpen(true);
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      <button className="btn btn-sm btn-danger" onClick={() => void removeUser(u.id)}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ActionModal
        open={userModalOpen}
        title={uId ? "Kullanıcıyı Düzenle" : "Yeni Kullanıcı Oluştur"}
        subtitle="Admin: tüm ayarlar · Operatör: günlük, bitki, cihaz & kamera · İzleyici: salt okunur"
        onClose={() => setUserModalOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Kullanıcı Adı
          <input className="input" value={uUsername} onChange={(e) => setUUsername(e.target.value)} placeholder="ornek: bahcevan" />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Görünen Ad
          <input className="input" value={uDisplayName} onChange={(e) => setUDisplayName(e.target.value)} placeholder="Örn: Ahmet Yılmaz" />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Rol (RBAC)
          <select className="input" value={uRole} onChange={(e) => setURole(e.target.value as "admin" | "operator" | "viewer")}>
            <option value="viewer">İzleyici (Sadece İzleme)</option>
            <option value="operator">Operatör (Günlük, Bitki, Cihaz &amp; Kamera)</option>
            <option value="admin">Admin (Tam Sistem &amp; Otomasyon Yetkisi)</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          {uId ? "Yeni Şifre (boş bırakılırsa değişmez)" : "Şifre"}
          <input className="input" type="password" value={uPassword} onChange={(e) => setUPassword(e.target.value)} placeholder="En az 4 karakter" />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
          <input type="checkbox" checked={uActive} onChange={(e) => setUActive(e.target.checked)} />
          Hesap Aktif
        </label>
        {userError && <div style={{ fontSize: 12, color: "var(--accent-red)" }}>{userError}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setUserModalOpen(false)}>İptal</button>
          <button className="btn btn-primary" onClick={() => void saveUserForm()}>Kaydet</button>
        </div>
      </ActionModal>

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

      <ActionModal
        open={newProfOpen}
        title="Yeni Yetiştirme Profili Oluştur"
        subtitle="Bu profil bitki ve besinden bağımsız olarak tüm döngülerde tekrar kullanılabilir."
        onClose={() => setNewProfOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Profil Adı
          <input className="input" value={profName} onChange={(e) => setProfName(e.target.value)} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Gündüz Sıcaklık (°C)
            <input className="input" value={profDayTemp} onChange={(e) => setProfDayTemp(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Gece Sıcaklık (°C)
            <input className="input" value={profNightTemp} onChange={(e) => setProfNightTemp(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Bağıl Nem (%)
            <input className="input" value={profRh} onChange={(e) => setProfRh(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Hedef VPD (kPa)
            <input className="input" value={profVpd} onChange={(e) => setProfVpd(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            pH Min
            <input className="input" value={profPhMin} onChange={(e) => setProfPhMin(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            pH Maks
            <input className="input" value={profPhMax} onChange={(e) => setProfPhMax(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            EC Min (mS/cm)
            <input className="input" value={profEcMin} onChange={(e) => setProfEcMin(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            EC Maks (mS/cm)
            <input className="input" value={profEcMax} onChange={(e) => setProfEcMax(e.target.value)} />
          </label>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setNewProfOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onCreateProfile({
                name: profName.trim() || "Özel Profil",
                day_temperature: Number(profDayTemp) || 25,
                night_temperature: Number(profNightTemp) || 20.5,
                humidity: Number(profRh) || 58,
                vpd: Number(profVpd) || 1.25,
                ph_min: Number(profPhMin) || 5.6,
                ph_max: Number(profPhMax) || 6.1,
                ec_min: Number(profEcMin) || 1.6,
                ec_max: Number(profEcMax) || 2.1,
              });
              setNewProfOpen(false);
            }}
          >
            Profili Kaydet
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={editProfId !== null}
        title="Yetiştirme Profilini Düzenle"
        subtitle="Her evre (Çimlenme, Erken Veg, Veg, Çiçeklenme) için hedefleri ayrı ayrı düzenleyebilirsiniz."
        onClose={() => setEditProfId(null)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Profil Adı
          <input className="input" value={editProfName} onChange={(e) => setEditProfName(e.target.value)} />
        </label>
        <div className="subtabs" style={{ flexWrap: "wrap" }}>
          {STAGE_LABELS.map((s) => (
            <button
              key={s.key}
              className={`subtab ${editStageKey === s.key ? "active" : ""}`}
              onClick={() => setEditStageKey(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {(() => {
          const st = editStages[editStageKey] || {};
          return (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Gündüz Sıcaklık (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.day_temperature ?? 25}
                  onChange={(e) => updateStageField("day_temperature", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Gece Sıcaklık (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.night_temperature ?? 20.5}
                  onChange={(e) => updateStageField("night_temperature", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Bağıl Nem (%)
                <input
                  className="input"
                  type="number"
                  step="1"
                  value={st.humidity ?? 58}
                  onChange={(e) => updateStageField("humidity", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Hedef VPD (kPa)
                <input
                  className="input"
                  type="number"
                  step="0.05"
                  value={st.vpd ?? 1.2}
                  onChange={(e) => updateStageField("vpd", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                pH Min
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ph_min ?? 5.6}
                  onChange={(e) => updateStageField("ph_min", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                pH Maks
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ph_max ?? 6.1}
                  onChange={(e) => updateStageField("ph_max", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                EC Min (mS/cm)
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ec_min ?? 1.4}
                  onChange={(e) => updateStageField("ec_min", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                EC Maks (mS/cm)
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={st.ec_max ?? 2.0}
                  onChange={(e) => updateStageField("ec_max", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Su Sıcaklığı (°C)
                <input
                  className="input"
                  type="number"
                  step="0.5"
                  value={st.water_temperature ?? 19.5}
                  onChange={(e) => updateStageField("water_temperature", Number(e.target.value))}
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Fotoperiyot (Saat) / Gün
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={24}
                    value={st.photoperiod ?? 18}
                    onChange={(e) => updateStageField("photoperiod", Number(e.target.value))}
                    title="Işık Saati"
                  />
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={180}
                    value={st.days ?? 14}
                    onChange={(e) => updateStageField("days", Number(e.target.value))}
                    title="Evre Günü"
                  />
                </div>
              </label>
            </div>
          );
        })()}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setEditProfId(null)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={() => {
              if (editProfId) {
                onUpdateProfile(editProfId, {
                  name: editProfName.trim() || "Cannabis Profili",
                  stages: editStages,
                });
              }
              setEditProfId(null);
            }}
          >
            Değişiklikleri Kaydet
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={Boolean(editCultivar)}
        onClose={() => setEditCultivar(null)}
        title={editCultivar ? `${editCultivar.name} · Detay & Profil` : "Genetik Detayı"}
        subtitle={editCultivar ? `${editCultivar.breeder} · Büyüme süresi ve profil eşleştirmesi` : ""}
      >
        {editCultivar && (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Genetik Tipi
                <select
                  className="input"
                  value={cGrowthType}
                  onChange={(e) => setCGrowthType(e.target.value)}
                >
                  <option value="photoperiod">Photoperiod</option>
                  <option value="autoflower">Autoflower</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Baskınlık (Indica / Sativa)
                <select
                  className="input"
                  value={cDominance}
                  onChange={(e) => setCDominance(e.target.value)}
                >
                  <option value="">Belirtilmedi</option>
                  <option value="Indica">Indica Dominant</option>
                  <option value="Sativa">Sativa Dominant</option>
                  <option value="Hybrid">Dengeli Hybrid</option>
                </select>
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Veg Süresi (gün)
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={180}
                  value={cVegDays}
                  onChange={(e) => setCVegDays(e.target.value)}
                />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Çiçeklenme (gün)
                <input
                  className="input"
                  type="number"
                  min={14}
                  max={180}
                  value={cFlowerDays}
                  onChange={(e) => setCFlowerDays(e.target.value)}
                />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Toplam Hasat (gün)
                <input
                  className="input"
                  type="number"
                  min={30}
                  max={365}
                  value={cTotalDays}
                  onChange={(e) => setCTotalDays(e.target.value)}
                />
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                EC Hassasiyeti
                <select
                  className="input"
                  value={cEcSens}
                  onChange={(e) => setCEcSens(e.target.value as "low" | "medium" | "high")}
                >
                  <option value="low">Düşük (Hassas)</option>
                  <option value="medium">Orta (Standart)</option>
                  <option value="high">Yüksek (Ağır Beslenen)</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Stretch (Uzama)
                <select
                  className="input"
                  value={cStretch}
                  onChange={(e) => setCStretch(e.target.value as "low" | "medium" | "high")}
                >
                  <option value="low">Düşük (&lt;1.5x)</option>
                  <option value="medium">Orta (1.5–2x)</option>
                  <option value="high">Yüksek (&gt;2x)</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Otonom Evre Geçişi
                <select
                  className="input"
                  value={cAutoStage ? "yes" : "no"}
                  onChange={(e) => setCAutoStage(e.target.value === "yes")}
                >
                  <option value="yes">Açık (Gün/Yaş Bazlı)</option>
                  <option value="no">Kapalı (Manuel / Işık)</option>
                </select>
              </label>
            </div>
            <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
              Önerilen / Bağlı Yetiştirme Profili
              <select
                className="input"
                value={cProfileId}
                onChange={(e) => setCProfileId(e.target.value)}
              >
                <option value="">Profil Seç...</option>
                {data.profiles.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
              Genetik Notları
              <input
                className="input"
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Örn: Yüksek EC toleranslı, LST önerilir..."
              />
            </label>
            {editCultivar.referenceUrl && (
              <a
                href={editCultivar.referenceUrl}
                target="_blank"
                rel="noreferrer"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--accent-green)" }}
              >
                <ExternalLink size={12} /> Üretici Referans Sayfası
              </a>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              {cProfileId && data.hasActiveCycle ? (
                <button
                  className="btn"
                  onClick={() => {
                    onApplyProfileToCycle(cProfileId);
                  }}
                >
                  Bu Profili Aktif Döngüye Bağla
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn" onClick={() => setEditCultivar(null)}>İptal</button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    onSaveCultivar({
                      ...(editCultivar.raw || {}),
                      id: editCultivar.id,
                      name: editCultivar.name,
                      breeder_id: editCultivar.breederId || editCultivar.raw?.breeder_id || "",
                      growth_type: cGrowthType,
                      dominance: cDominance,
                      ec_sensitivity: cEcSens,
                      stretch_factor: cStretch,
                      auto_stage_progression: cAutoStage,
                      veg_days: Number(cVegDays) || 28,
                      flowering_days: Number(cFlowerDays) || 56,
                      total_days: Number(cTotalDays) || 90,
                      recommended_profile_id: cProfileId,
                      notes: cNotes,
                    });
                    setEditCultivar(null);
                  }}
                >
                  Kaydet
                </button>
              </div>
            </div>
          </div>
        )}
      </ActionModal>
    </div>
  );
}
