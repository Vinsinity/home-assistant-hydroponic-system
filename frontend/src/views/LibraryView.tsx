import { useState } from "react";
import { Copy, Download, FlaskConical, Leaf, Pencil, Plus, Search, Settings, Sliders, Trash2 } from "lucide-react";
import type { GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

const STAGE_LABELS: Array<{ key: string; label: string }> = [
  { key: "germination", label: "Çimlenme" },
  { key: "early_veg", label: "Erken Veg" },
  { key: "veg", label: "Veg" },
  { key: "bloom", label: "Çiçeklenme (Bloom)" },
];

interface Props {
  data: GrowOsState;
  activeTab: "genetics" | "nutrients" | "profiles" | "area";
  onTabChange: (tab: "genetics" | "nutrients" | "profiles" | "area") => void;
  onOpenOnboarding: () => void;
  onToggleNutrientInventory: (id: string) => void;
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
  onDuplicateProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onApplyProfileToCycle: (id: string) => void;
  onUpdateArea: (name: string, dimensions: string, method: string) => void;
  onExportBackup: () => void;
}

export function LibraryView({
  data,
  activeTab,
  onTabChange,
  onOpenOnboarding,
  onToggleNutrientInventory,
  onCreateProfile,
  onUpdateProfile,
  onDuplicateProfile,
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
  const [inventoryOnly, setInventoryOnly] = useState(false);
  const [areaEditOpen, setAreaEditOpen] = useState(false);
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
    base_nutrient: "Temel Besin",
    additive: "Katkı / Takviye",
    biostimulant: "Biyostimülan",
    pk_booster: "PK Güçlendirici",
    bloom_booster: "Çiçeklenme Güçlendirici",
    root_booster: "Kök Güçlendirici",
    calmag: "Cal-Mag",
    ph_adjuster: "pH Düzenleyici",
    flush: "Flush / Temizleyici",
    silica: "Silika",
    enzyme: "Enzim",
    foliar: "Yaprak Besini",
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
    if (inventoryOnly && !n.inInventory) return false;
    if (!qLower) return true;
    return (
      n.name.toLowerCase().includes(qLower) ||
      n.brand.toLowerCase().includes(qLower) ||
      (n.line || "").toLowerCase().includes(qLower) ||
      formatCategory(n.category).toLowerCase().includes(qLower)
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
          <div className="card-head">
            <h3>Cannabis Genetik Kataloğu</h3>
            <span className="pill ok">
              {filteredGenetics.length} / {data.genetics.length} Genetik
            </span>
          </div>
          {filteredGenetics.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Eşleşen genetik bulunamadı.</p>
          ) : (
            filteredGenetics.map((g) => (
              <div key={g.id} className="list-row">
                <div>
                  <strong>{g.name}</strong>{" "}
                  <span style={{ color: "var(--text-muted)", fontSize: 12.5 }}>· {g.breeder}</span>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {g.type} · {g.duration}
                  </div>
                </div>
                <span className={`pill ${g.inUse ? "ok" : ""}`}>
                  {g.inUse ? "Aktif Döngüde" : g.type}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "nutrients" && (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
            <h3>Üretici Besin Kataloğu &amp; Envanterim</h3>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="pill info">
                {filteredNutrients.length} / {data.nutrients.length} Ürün
              </span>
              <span className="pill ok">{inInventoryCount} Envanterde</span>
            </div>
          </div>
          {filteredNutrients.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Eşleşen besin ürünü bulunamadı.</p>
          ) : (
            Object.entries(nutrientsByBrand).map(([brand, items]) => (
              <div key={brand} style={{ marginTop: 14 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 10px",
                    borderRadius: 8,
                    background: "rgba(255,255,255,0.03)",
                    borderBottom: "1px solid var(--border-subtle)",
                    marginBottom: 4,
                  }}
                >
                  <strong style={{ fontSize: 13.5, color: "var(--accent-green)" }}>{brand}</strong>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{items.length} ürün</span>
                </div>
                {items.map((n) => {
                  const metaParts = [
                    n.line,
                    formatCategory(n.category),
                    n.npk ? `NPK ${n.npk}` : "",
                    n.form === "liquid" ? "Sıvı" : n.form === "powder" ? "Toz" : n.form || "",
                  ].filter(Boolean);
                  return (
                    <div key={n.id} className="list-row">
                      <div>
                        <strong>{n.name}</strong>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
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
                      >
                        {n.inInventory ? "Envanterimde ✓" : <><Plus size={12} /> Envantere Ekle</>}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))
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
                  <strong>{prof.name}</strong>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    VPD {prof.vpdTarget} · Sıcaklık {prof.tempTarget} · Nem {prof.rhTarget} · pH {prof.phTarget} · EC {prof.ecTarget}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  {prof.inUse ? (
                    <span className="pill ok">Aktif Döngüde</span>
                  ) : (
                    data.hasActiveCycle && (
                      <button className="btn btn-sm btn-primary" onClick={() => onApplyProfileToCycle(prof.id)}>
                        Döngüye Bağla
                      </button>
                    )
                  )}
                  <button className="btn btn-sm" onClick={() => openEditProfile(prof)}>
                    <Pencil size={12} /> Düzenle
                  </button>
                  <button className="btn btn-sm" onClick={() => onDuplicateProfile(prof.id)}>
                    <Copy size={12} /> Kopyala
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
      )}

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
    </div>
  );
}
