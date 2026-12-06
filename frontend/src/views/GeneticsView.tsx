import { useState } from "react";
import { ChevronDown, ChevronRight, Leaf, Pencil, Search } from "lucide-react";
import type { GeneticItem, GrowOsState } from "../types";

interface Props {
  data: GrowOsState;
  onOpenCultivar: (cultivarId: string) => void;
}

export function GeneticsView({ data, onOpenCultivar }: Props) {
  const [query, setQuery] = useState("");
  const [breederFilter, setBreederFilter] = useState("all");
  const [growthFilter, setGrowthFilter] = useState("all");
  const [expandedBreeders, setExpandedBreeders] = useState<Record<string, boolean>>({});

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
              Markalara göre gruplu — açmak için markaya tıklayın, EC hassasiyeti, süre ve profil eşleştirmek için Detay &amp; Profil sayfasını açın.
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
                            <button className="btn btn-sm" onClick={() => onOpenCultivar(g.id)}>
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
    </div>
  );
}
