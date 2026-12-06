import { useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Leaf, Pencil, Search } from "lucide-react";
import type { GeneticItem, GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  onSaveCultivar: (cultivar: Record<string, any>) => void;
  onApplyProfileToCycle?: (id: string) => void;
}

export function GeneticsView({ data, onSaveCultivar, onApplyProfileToCycle }: Props) {
  const [query, setQuery] = useState("");
  const [breederFilter, setBreederFilter] = useState("all");
  const [growthFilter, setGrowthFilter] = useState("all");
  const [expandedBreeders, setExpandedBreeders] = useState<Record<string, boolean>>({});
  const [editCultivar, setEditCultivar] = useState<GeneticItem | null>(null);
  const [cGrowthType, setCGrowthType] = useState("photoperiod");
  const [cDominance, setCDominance] = useState("");
  const [cEcSens, setCEcSens] = useState<"low" | "medium" | "high">("medium");
  const [cStretch, setCStretch] = useState<"low" | "medium" | "high">("medium");
  const [cAutoStage, setCAutoStage] = useState(false);
  const [cVegDays, setCVegDays] = useState("28");
  const [cFlowerDays, setCFlowerDays] = useState("56");
  const [cTotalDays, setCTotalDays] = useState("90");
  const [cProfileId, setCProfileId] = useState("");
  const [cNotes, setCNotes] = useState("");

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

  const qLower = query.trim().toLowerCase();
  const breederCounts = data.genetics.reduce<Record<string, number>>((acc, g) => {
    acc[g.breeder] = (acc[g.breeder] || 0) + 1;
    return acc;
  }, {});
  const breeders = Object.keys(breederCounts).sort((a, b) => a.localeCompare(b, "tr"));

  const filteredGenetics = data.genetics.filter((g) => {
    if (breederFilter !== "all" && g.breeder !== breederFilter) return false;
    if (growthFilter !== "all" && g.type !== growthFilter) return false;
    if (!qLower) return true;
    return g.name.toLowerCase().includes(qLower) || g.breeder.toLowerCase().includes(qLower);
  });

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 240px" }}>
          <Search
            size={15}
            style={{ position: "absolute", left: 12, top: 12, color: "var(--text-muted)" }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Genetik veya breeder ara..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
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
      </div>

      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <h3>
              <Leaf size={16} style={{ color: "var(--accent-green)" }} />
              Cannabis Genetik Kataloğu
            </h3>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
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
                Dominans
                <input
                  className="input"
                  value={cDominance}
                  onChange={(e) => setCDominance(e.target.value)}
                  placeholder="Örn: Indica %70 / Sativa %30"
                />
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Veg (gün)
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
                    onApplyProfileToCycle?.(cProfileId);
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
