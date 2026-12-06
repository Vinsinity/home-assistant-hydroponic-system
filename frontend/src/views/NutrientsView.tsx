import { useState } from "react";
import { Beaker, BookOpen, ChevronDown, ChevronRight, FlaskConical, Package, Plus, Search, Trash2 } from "lucide-react";
import type { GrowOsState } from "../types";

export type NutrientsTab = "catalog" | "program" | "inventory";

interface Props {
  data: GrowOsState;
  activeTab: NutrientsTab;
  onTabChange: (tab: NutrientsTab) => void;
  onOpenNutrient: (nutrientId: string) => void;
  onToggleNutrientInventory: (id: string) => void;
  onAddNutrientProgram: (programId: string, scope: "core" | "complete") => void;
}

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
  additive: "Katkı & Takviye",
  root_enhancer: "Kök Güçlendirici",
  bloom_booster: "Çiçeklenme Güçlendirici",
  calmag: "Cal-Mag",
  enzyme: "Enzim",
  silica: "Silika",
  ph_adjuster: "pH Düzenleyici",
};

const PHASE_LABELS: Record<string, string> = {
  all: "Tüm Evreler",
  germination: "Çimlenme",
  early_veg: "Erken Veg",
  veg: "Veg (Büyüme)",
  bloom: "Bloom (Çiçeklenme)",
  harvest: "Hasat / Flush",
};

const MEDIUM_LABELS: Record<string, string> = {
  all: "Tüm Ortamlar",
  hydro_coco: "Hydro / Coco",
  hydro: "Hydro / RDWC",
  coco: "Coco",
  soil: "Toprak",
};

export function NutrientsView({
  data,
  activeTab,
  onTabChange,
  onOpenNutrient,
  onToggleNutrientInventory,
  onAddNutrientProgram,
}: Props) {
  const [query, setQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [expandedBrands, setExpandedBrands] = useState<Record<string, boolean>>({});
  const [expandedProgBrands, setExpandedProgBrands] = useState<Record<string, boolean>>({});

  const formatCategory = (cat: string) => CATEGORY_LABELS[cat] || cat;

  const inventoryItems = data.nutrients.filter((n) => n.inInventory);
  const sourcePool = activeTab === "inventory" ? inventoryItems : data.nutrients;

  const brandCounts = sourcePool.reduce<Record<string, number>>((acc, n) => {
    acc[n.brand] = (acc[n.brand] || 0) + 1;
    return acc;
  }, {});
  const brands = Object.keys(brandCounts).sort((a, b) => a.localeCompare(b, "tr"));
  const categories = Array.from(new Set(sourcePool.map((n) => n.category))).sort((a, b) =>
    formatCategory(a).localeCompare(formatCategory(b), "tr")
  );

  const qLower = query.trim().toLowerCase();
  const filteredNutrients = sourcePool.filter((n) => {
    if (brandFilter !== "all" && n.brand !== brandFilter) return false;
    if (categoryFilter !== "all" && n.category !== categoryFilter) return false;
    if (phaseFilter !== "all" && (n.phase || "all") !== phaseFilter) return false;
    if (!qLower) return true;
    return (
      n.name.toLowerCase().includes(qLower) ||
      n.brand.toLowerCase().includes(qLower) ||
      (n.line || "").toLowerCase().includes(qLower) ||
      formatCategory(n.category).toLowerCase().includes(qLower) ||
      (n.description || "").toLowerCase().includes(qLower)
    );
  });

  const nutrientsByBrand = filteredNutrients.reduce<Record<string, typeof filteredNutrients>>((acc, item) => {
    (acc[item.brand] ||= []).push(item);
    return acc;
  }, {});

  const progBrandCounts = data.nutrientPrograms.reduce<Record<string, number>>((acc, pr) => {
    acc[pr.brand] = (acc[pr.brand] || 0) + 1;
    return acc;
  }, {});
  const progBrands = Object.keys(progBrandCounts).sort((a, b) => a.localeCompare(b, "tr"));

  const renderProductGroups = (isInventoryPage: boolean) => {
    if (isInventoryPage && inventoryItems.length === 0) {
      return (
        <div style={{ padding: "18px 4px", display: "grid", gap: 10 }}>
          <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
            Envanterinizde henüz kayıtlı besin ürünü yok. Ürün Kataloğu veya Besleme Programları sekmesinden kullandığınız ürünleri ekleyebilirsiniz.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-sm btn-primary" onClick={() => onTabChange("catalog")}>
              <FlaskConical size={13} /> Ürün Kataloğuna Git
            </button>
            <button className="btn btn-sm" onClick={() => onTabChange("program")}>
              <BookOpen size={13} /> Besleme Programlarına Git
            </button>
          </div>
        </div>
      );
    }

    if (filteredNutrients.length === 0) {
      return <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Eşleşen besin ürünü bulunamadı.</p>;
    }

    const autoExpand =
      isInventoryPage ||
      Boolean(qLower || brandFilter !== "all" || categoryFilter !== "all" || phaseFilter !== "all");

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
            onClick={() => setExpandedBrands((prev) => ({ ...prev, [brand]: !isOpen }))}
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
              {!isInventoryPage && brandInv > 0 && <span className="pill ok">{brandInv} envanterde</span>}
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
                    <strong style={{ fontSize: 12, color: "var(--text-primary)" }}>{formatCategory(cat)}</strong>
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{byCategory[cat].length} ürün</span>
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
                            <span
                              className={`pill ${n.phase === "bloom" ? "warn" : n.phase === "veg" || n.phase === "early_veg" ? "ok" : "info"}`}
                            >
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
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <button
                            className="btn btn-sm"
                            onClick={() => onOpenNutrient(n.id)}
                            title="Laboratuvar seviyesi kimyasal, NPK, EC/pH ve karışım detayları"
                          >
                            <Beaker size={12} /> Lab Detayı
                          </button>
                          {isInventoryPage ? (
                            <button
                              className="btn btn-sm"
                              style={{ color: "var(--accent-red)" }}
                              onClick={() => onToggleNutrientInventory(n.id)}
                              title="Envanterden çıkar"
                            >
                              <Trash2 size={12} /> Çıkar
                            </button>
                          ) : (
                            <button
                              className={`btn btn-sm ${n.inInventory ? "btn-primary" : ""}`}
                              onClick={() => onToggleNutrientInventory(n.id)}
                              title={n.inInventory ? "Envanterden çıkarmak için tıklayın" : "Envantere ekle"}
                            >
                              {n.inInventory ? (
                                "Envanterde ✓"
                              ) : (
                                <>
                                  <Plus size={12} /> Envantere Ekle
                                </>
                              )}
                            </button>
                          )}
                        </div>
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
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="subtabs" role="tablist" aria-label="Besin sayfaları">
        <button
          className={`subtab ${activeTab === "catalog" ? "active" : ""}`}
          onClick={() => onTabChange("catalog")}
        >
          <FlaskConical size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Ürün Kataloğu ({data.nutrients.length})
        </button>
        <button
          className={`subtab ${activeTab === "program" ? "active" : ""}`}
          onClick={() => onTabChange("program")}
        >
          <BookOpen size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Besleme Programları ({data.nutrientPrograms.length})
        </button>
        <button
          className={`subtab ${activeTab === "inventory" ? "active" : ""}`}
          onClick={() => onTabChange("inventory")}
        >
          <Package size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Envanterim ({inventoryItems.length})
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 240px" }}>
          <Search
            size={15}
            style={{ position: "absolute", left: 12, top: 12, color: "var(--text-muted)" }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder={
              activeTab === "program"
                ? "Besleme programı, seri veya marka ara..."
                : "Besin ürünü, seri veya marka ara..."
            }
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
          <option value="all">
            Tüm Markalar ({activeTab === "program" ? progBrands.length : brands.length})
          </option>
          {(activeTab === "program" ? progBrands : brands).map((b) => (
            <option key={b} value={b}>
              {b} ({activeTab === "program" ? progBrandCounts[b] : brandCounts[b]})
            </option>
          ))}
        </select>
        {activeTab !== "program" && (
          <>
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
          </>
        )}
      </div>

      {activeTab === "program" ? (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3>
                <BookOpen size={16} style={{ color: "var(--accent-green)" }} />
                Üretici Besleme Programları
              </h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Markaların hazır besleme şemaları — tek tıkla temel veya tam ürün setini envanterinize ekleyin.
              </div>
            </div>
            <span className="pill info">{data.nutrientPrograms.length} program</span>
          </div>
          {(() => {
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
                    onClick={() => setExpandedProgBrands((prev) => ({ ...prev, [brand]: !isOpen }))}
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
                            <button className="btn btn-sm" onClick={() => onAddNutrientProgram(pr.id, "core")}>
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
          })()}
        </div>
      ) : activeTab === "inventory" ? (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3>
                <Package size={16} style={{ color: "var(--accent-green)" }} />
                Besin Envanterim
              </h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Elinizde bulunan ve dozaj pompalarına atanabilen aktif besin ürünleri.
              </div>
            </div>
            <span className="pill ok">{inventoryItems.length} ürün envanterde</span>
          </div>
          {renderProductGroups(true)}
        </div>
      ) : (
        <div className="card">
          <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3>
                <FlaskConical size={16} style={{ color: "var(--accent-green)" }} />
                Üretici Ürün Kataloğu
              </h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Markalara, besin türlerine ve kullanım dönemlerine göre gruplu — açmak için markaya tıklayın.
              </div>
            </div>
            <span className="pill info">{filteredNutrients.length} ürün</span>
          </div>
          {renderProductGroups(false)}
        </div>
      )}
    </div>
  );
}
