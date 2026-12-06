import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  Pencil,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { GrowOsState } from "../types";
import { PROFILE_STAGE_DEFS, stageDisplayLabel } from "./ProfileEditorView";
import {
  MASTER_PROFILE_TEMPLATES,
  MasterProfileTemplate,
  PROFILE_TYPE_LABELS,
  stageColor,
} from "../data/profileTemplates";

interface Props {
  data: GrowOsState;
  onNewProfile: () => void;
  onCreateFromTemplate: (tpl: MasterProfileTemplate) => Promise<void> | void;
  onEditProfile: (profileId: string) => void;
  onDuplicateProfile: (prof: GrowOsState["profiles"][number]) => void;
  onDeleteProfile: (profileId: string) => void;
  onApplyProfileToCycle: (profileId: string) => void;
}

export function ProfilesView({
  data,
  onNewProfile,
  onCreateFromTemplate,
  onEditProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onApplyProfileToCycle,
}: Props) {
  const [showTemplates, setShowTemplates] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string, defaultOpen: boolean) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? defaultOpen),
    }));
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {/* Üst Başlık & Uzman Şablon Çekmecesi */}
      <div className="card" style={{ display: "grid", gap: 14, padding: "16px 20px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 15.5 }}>
              <Sliders size={16} style={{ color: "var(--accent-green)" }} />
              Yetiştirme Profilleri ({data.profiles.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
              Işık, dimmer rampası, gündüz/gece iklim, pH/EC ve çoklu kanal besin reçetelerini yöneten otonom programlar.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn btn-sm" onClick={() => setShowTemplates((v) => !v)}>
              <Sparkles size={13} />
              {showTemplates ? "Şablonları Gizle" : "Hazır Uzman Şablonlar (6)"}
            </button>
            <button className="btn btn-sm btn-primary" onClick={onNewProfile}>
              <Plus size={14} /> Yeni Profil Oluştur
            </button>
          </div>
        </div>

        {showTemplates && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 10,
              paddingTop: 12,
              borderTop: "1px solid var(--border-subtle)",
            }}
          >
            {MASTER_PROFILE_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  display: "grid",
                  gap: 10,
                  alignContent: "space-between",
                }}
              >
                <div style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>{tpl.title}</strong>
                    <span className="pill" style={{ fontSize: 10.5, whiteSpace: "nowrap" }}>
                      {tpl.badge}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
                    {tpl.subtitle}
                  </p>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      display: "flex",
                      height: 6,
                      flex: 1,
                      maxWidth: 140,
                      borderRadius: 999,
                      overflow: "hidden",
                      gap: 1,
                      background: "rgba(255,255,255,0.06)",
                    }}
                  >
                    {tpl.stage_order.map((sk) => (
                      <div
                        key={sk}
                        style={{
                          flex: tpl.stages[sk]?.planned_days || 7,
                          background: stageColor(sk),
                        }}
                      />
                    ))}
                  </div>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      await onCreateFromTemplate(tpl);
                      setShowTemplates(false);
                    }}
                  >
                    <Plus size={12} /> Şablonu Ekle
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Profil Kartları */}
      {data.profiles.length === 0 ? (
        <div className="card" style={{ padding: "20px" }}>
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Henüz kayıtlı profil yok. Hazır uzman şablonlardan ekleyebilir veya sıfırdan oluşturabilirsiniz.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {data.profiles.map((prof) => {
            const raw = prof.raw || {};
            const rawStages = (raw.stages || {}) as Record<string, Record<string, any>>;
            const rawOrder: string[] = Array.isArray(raw.stage_order)
              ? raw.stage_order.map(String)
              : PROFILE_STAGE_DEFS.map((d) => d.key);
            const orderedKeys = Array.from(new Set([...rawOrder, ...Object.keys(rawStages)])).filter(
              (k) => rawStages[k] && rawStages[k]?.enabled !== false
            );
            const totalDays = orderedKeys.reduce(
              (acc, k) => acc + Number(rawStages[k]?.planned_days ?? rawStages[k]?.days ?? 14),
              0
            );

            const pol = raw.automation_policy || {};
            const ptype = String(raw.profile_type || "photoperiod");
            const method = String(raw.target_method || prof.method || "RDWC");
            const recipeStageCount = orderedKeys.filter(
              (k) => Array.isArray(rawStages[k]?.nutrient_recipe) && rawStages[k].nutrient_recipe.length > 0
            ).length;

            const ecVals = orderedKeys.map((k) => Number(rawStages[k]?.ec_max ?? 0)).filter((v) => v > 0);
            const vpdVals = orderedKeys.map((k) => Number(rawStages[k]?.vpd ?? 0)).filter((v) => v > 0);
            const tempVals = orderedKeys.map((k) => Number(rawStages[k]?.day_temperature ?? 0)).filter((v) => v > 0);
            const dimVals = orderedKeys.map((k) => Number(rawStages[k]?.light_intensity ?? 0)).filter((v) => v > 0);

            const ecRange =
              ecVals.length > 0
                ? `${Math.min(...ecVals).toFixed(1)} – ${Math.max(...ecVals).toFixed(1)} mS/cm`
                : "0 mS/cm";
            const vpdRange =
              vpdVals.length > 0
                ? `${Math.min(...vpdVals).toFixed(2)} – ${Math.max(...vpdVals).toFixed(2)} kPa`
                : "—";
            const tempRange =
              tempVals.length > 0
                ? `${Math.min(...tempVals).toFixed(1)}° – ${Math.max(...tempVals).toFixed(1)}°C`
                : "—";
            const dimRange =
              dimVals.length > 0 ? `%${Math.min(...dimVals)} – %${Math.max(...dimVals)}` : "%0";

            const activePolicies: string[] = [];
            if (pol.auto_stage_advance) activePolicies.push("Oto-Evre");
            if (pol.ec_ramp_mode === "linear_ramp") activePolicies.push("Doğrusal Rampa");
            if (pol.auto_dimmer_control !== false) activePolicies.push("Oto-Dimmer");
            if (pol.auto_climate_setpoints !== false) activePolicies.push("Oto-İklim");

            const defaultOpen = Boolean(prof.inUse);
            const isOpen = expandedIds[prof.id] ?? defaultOpen;

            let cumDay = 1;
            const stageRows = orderedKeys.map((key) => {
              const s = rawStages[key] || {};
              const days = Math.max(1, Number(s.planned_days ?? s.days ?? 14));
              const startD = cumDay;
              const endD = cumDay + days - 1;
              cumDay = endD + 1;
              const recCount = Array.isArray(s.nutrient_recipe) ? s.nutrient_recipe.length : 0;
              return {
                key,
                label: stageDisplayLabel(key, s),
                days,
                startD,
                endD,
                s,
                recCount,
                color: stageColor(key),
              };
            });

            return (
              <div
                key={prof.id}
                className="card"
                style={{
                  display: "grid",
                  gap: 12,
                  padding: "16px 20px",
                  border: prof.inUse
                    ? "1px solid rgba(52, 211, 153, 0.55)"
                    : "1px solid var(--border-subtle)",
                }}
              >
                {/* Üst Satır: Sol Başlık + Sağ Sabit Aksiyonlar */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) auto",
                    gap: 16,
                    alignItems: "start",
                  }}
                >
                  <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 15 }}>{prof.name}</strong>
                      {prof.inUse && <span className="pill ok">Aktif Döngüde</span>}
                      <span className="pill info" style={{ fontSize: 11 }}>
                        {PROFILE_TYPE_LABELS[ptype] || ptype} · {method}
                      </span>
                      <span className="pill" style={{ fontSize: 11 }}>
                        {orderedKeys.length} evre · {totalDays} gün
                      </span>
                      {recipeStageCount > 0 && (
                        <span className="pill ok" style={{ fontSize: 11 }}>
                          {recipeStageCount}/{orderedKeys.length} evre reçeteli
                        </span>
                      )}
                    </div>
                    {raw.description && (
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--text-muted)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                        title={raw.description}
                      >
                        {raw.description}
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "nowrap" }}>
                    <button
                      className="btn btn-sm"
                      onClick={() => toggleExpand(prof.id, defaultOpen)}
                      title="Evre detay tablosunu aç/kapat"
                    >
                      {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      {isOpen ? "Tabloyu Gizle" : "Evre Tablosu"}
                    </button>
                    {data.hasActiveCycle && !prof.inUse && (
                      <button
                        className="btn btn-sm"
                        onClick={() => onApplyProfileToCycle(prof.id)}
                        title="Aktif döngüye bağla"
                      >
                        <Link2 size={13} /> Bağla
                      </button>
                    )}
                    <button className="btn btn-sm btn-primary" onClick={() => onEditProfile(prof.id)}>
                      <Pencil size={13} /> Düzenle
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => onDuplicateProfile(prof)}
                      title="Profili Kopyala"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      className="btn btn-sm"
                      style={{ color: "var(--accent-red)" }}
                      title="Profili Sil"
                      onClick={() => {
                        if (window.confirm(`"${prof.name}" profilini silmek istiyor musunuz?`)) {
                          onDeleteProfile(prof.id);
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Kompakt Özet Metrik Şeridi */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                    gap: 10,
                    padding: "9px 14px",
                    borderRadius: 9,
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12,
                  }}
                >
                  <div>
                    <span style={{ color: "var(--text-muted)", display: "block", fontSize: 10.5 }}>
                      EC Aralığı
                    </span>
                    <strong className="tabular">{ecRange}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-muted)", display: "block", fontSize: 10.5 }}>
                      Gündüz Sıcaklık &amp; VPD
                    </span>
                    <strong className="tabular">
                      {tempRange} · {vpdRange}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-muted)", display: "block", fontSize: 10.5 }}>
                      LED Dimmer Eğrisi
                    </span>
                    <strong className="tabular">{dimRange}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-muted)", display: "block", fontSize: 10.5 }}>
                      Otonom Sürüş
                    </span>
                    <strong style={{ fontWeight: 500, color: "var(--text-secondary)" }}>
                      {activePolicies.length > 0 ? activePolicies.join(" · ") : "Standart Hedef"}
                    </strong>
                  </div>
                </div>

                {/* Orantılı Tek Satır Evre Zaman Çizelgesi (Tıklanabilir) */}
                <div
                  onClick={() => toggleExpand(prof.id, defaultOpen)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") toggleExpand(prof.id, defaultOpen);
                  }}
                  title="Evre tablosunu açmak/kapatmak için tıklayın"
                  style={{
                    display: "flex",
                    gap: 3,
                    cursor: "pointer",
                    userSelect: "none",
                  }}
                >
                  {stageRows.map((row) => (
                    <div
                      key={row.key}
                      style={{
                        flex: Math.max(row.days, 4),
                        minWidth: 0,
                        padding: "6px 8px",
                        borderRadius: 7,
                        background: "var(--bg-elevated)",
                        borderTop: `3px solid ${row.color}`,
                        borderRight: "1px solid var(--border-subtle)",
                        borderBottom: "1px solid var(--border-subtle)",
                        borderLeft: "1px solid var(--border-subtle)",
                      }}
                      title={`${row.label} · Gün ${row.startD}–${row.endD} (${row.days}g) · EC ${row.s.ec_min ?? 0}–${row.s.ec_max ?? 0}`}
                    >
                      <div
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {row.label}
                      </div>
                      <div
                        className="tabular"
                        style={{
                          fontSize: 10.5,
                          color: "var(--text-muted)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {row.days}g · EC {row.s.ec_max ?? 0}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Açılır Tam Hizalı Evre Tablosu (Veri Kaybı Sıfır, Taşma Sıfır) */}
                {isOpen && (
                  <div
                    style={{
                      overflowX: "auto",
                      borderRadius: 9,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-elevated)",
                    }}
                  >
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: 12,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            borderBottom: "1px solid var(--border-subtle)",
                            color: "var(--text-muted)",
                            fontSize: 11,
                            textAlign: "left",
                          }}
                        >
                          <th style={{ padding: "8px 12px" }}>Evre</th>
                          <th style={{ padding: "8px 10px" }}>Takvim</th>
                          <th style={{ padding: "8px 10px" }}>Işık / Dimmer</th>
                          <th style={{ padding: "8px 10px" }}>Gündüz / Gece</th>
                          <th style={{ padding: "8px 10px" }}>Nem &amp; VPD</th>
                          <th style={{ padding: "8px 10px" }}>CO₂</th>
                          <th style={{ padding: "8px 10px" }}>pH Aralığı</th>
                          <th style={{ padding: "8px 10px" }}>EC Hedefi</th>
                          <th style={{ padding: "8px 10px" }}>Su / Min DO</th>
                          <th style={{ padding: "8px 12px", textAlign: "right" }}>Reçete</th>
                        </tr>
                      </thead>
                      <tbody className="tabular">
                        {stageRows.map((row, idx) => (
                          <tr
                            key={row.key}
                            style={{
                              borderBottom:
                                idx < stageRows.length - 1
                                  ? "1px solid rgba(255,255,255,0.04)"
                                  : "none",
                            }}
                          >
                            <td style={{ padding: "8px 12px", fontWeight: 600 }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  width: 8,
                                  height: 8,
                                  borderRadius: 99,
                                  background: row.color,
                                  marginRight: 8,
                                }}
                              />
                              {row.label}
                            </td>
                            <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>
                              Gün {row.startD}–{row.endD}{" "}
                              <span style={{ color: "var(--text-muted)" }}>({row.days}g)</span>
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              {row.s.photoperiod ?? 18}s · %{row.s.light_intensity ?? 0}
                              {Number(row.s.ppfd_target) > 0 ? (
                                <span style={{ color: "var(--text-muted)" }}>
                                  {" "}
                                  ({row.s.ppfd_target} PPFD)
                                </span>
                              ) : null}
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              {row.s.day_temperature ?? "—"}°C /{" "}
                              <span style={{ color: "var(--text-muted)" }}>
                                {row.s.night_temperature ?? "—"}°C
                              </span>
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              %{row.s.humidity ?? "—"} · {row.s.vpd ?? "—"} kPa
                            </td>
                            <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>
                              {row.s.co2 ? `${row.s.co2} ppm` : "—"}
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              {row.s.ph_min ?? 0} – {row.s.ph_max ?? 0}
                            </td>
                            <td style={{ padding: "8px 10px", fontWeight: 600, color: "var(--accent-cyan)" }}>
                              {row.s.ec_min ?? 0} – {row.s.ec_max ?? 0} mS
                            </td>
                            <td style={{ padding: "8px 10px", color: "var(--text-secondary)" }}>
                              {row.s.water_temperature ?? "—"}°C · {row.s.do_minimum ?? "—"} mg/L
                            </td>
                            <td style={{ padding: "8px 12px", textAlign: "right" }}>
                              {row.recCount > 0 ? (
                                <span className="pill ok" style={{ fontSize: 10.5 }}>
                                  {row.recCount} ürün
                                </span>
                              ) : (
                                <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Sade Su</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
