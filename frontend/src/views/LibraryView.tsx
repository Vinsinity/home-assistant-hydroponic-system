import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, FlaskConical, Pencil, Plus, Search, Settings, Shield, Trash2, UserPlus } from "lucide-react";
import type { GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  token?: string;
  currentUser?: { id: string; username: string; display_name: string; role: "admin" | "operator" | "viewer" } | null;
  activeTab: "nutrients" | "area";
  onTabChange: (tab: "nutrients" | "area") => void;
  onOpenOnboarding: () => void;
  onToggleNutrientInventory: (id: string) => void;
  onAddNutrientProgram: (programId: string, scope: "core" | "complete") => void;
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
  onUpdateArea,
  onExportBackup,
}: Props) {
  const tab = activeTab;
  const setTab = onTabChange;
  const [query, setQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [inventoryOnly, setInventoryOnly] = useState(false);
  const [nutrientMode, setNutrientMode] = useState<"products" | "programs">("products");
  const [expandedBrands, setExpandedBrands] = useState<Record<string, boolean>>({});
  const [expandedProgBrands, setExpandedProgBrands] = useState<Record<string, boolean>>({});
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
  const [areaEditOpen, setAreaEditOpen] = useState(false);
  const [aName, setAName] = useState(data.areaName);
  const [aDim, setADim] = useState(data.dimensions);
  const [aMethod, setAMethod] = useState(data.method);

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
        <button className={`subtab ${tab === "nutrients" ? "active" : ""}`} onClick={() => setTab("nutrients")}>
          <FlaskConical size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Besin Kataloğu ({data.nutrients.length})
        </button>
        <button className={`subtab ${tab === "area" ? "active" : ""}`} onClick={() => setTab("area")}>
          <Settings size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Alan &amp; Sistem Ayarları
        </button>
      </div>

      {tab === "nutrients" && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: 12, top: 12, color: "var(--text-muted)" }}
            />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Besin ürünü, seri veya marka ara..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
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
    </div>
  );
}
