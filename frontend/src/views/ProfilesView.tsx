import { useState } from "react";
import { Copy, Cpu, Droplets, FlaskConical, Link2, Pencil, Plus, Sliders, Sparkles, Sun, Trash2, Zap } from "lucide-react";
import type { GrowOsState } from "../types";
import { PROFILE_STAGE_DEFS, stageDisplayLabel } from "./ProfileEditorView";
import { MASTER_PROFILE_TEMPLATES, MasterProfileTemplate, PROFILE_TYPE_LABELS, stageColor } from "../data/profileTemplates";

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

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Header & Template Launcher Card */}
      <div className="card" style={{ display: "grid", gap: 14 }}>
        <div className="card-head" style={{ flexWrap: "wrap", gap: 12, marginBottom: 0 }}>
          <div>
            <h3>
              <Sliders size={16} style={{ color: "var(--accent-green)" }} />
              Otonom Yetiştirme Programları &amp; Profiller ({data.profiles.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
              Her profil; ışık saati, dimmer eğrisi, gündüz/gece klima hedefi, VPD/nem, CO₂, su sıcaklığı/DO ve çoklu kanal besin reçetesini otonom yönetir.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-sm" onClick={() => setShowTemplates((v) => !v)}>
              <Sparkles size={14} /> {showTemplates ? "Şablon Galerisini Gizle" : "Uzman Şablon Galerisi (6)"}
            </button>
            <button className="btn btn-sm btn-primary" onClick={onNewProfile}>
              <Plus size={14} /> Sıfırdan Profil Oluştur
            </button>
          </div>
        </div>

        {showTemplates && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(275px, 1fr))",
              gap: 10,
              paddingTop: 10,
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
                  gap: 8,
                  alignContent: "space-between",
                }}
              >
                <div style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 13.5 }}>{tpl.title}</strong>
                    <span className="pill ok" style={{ fontSize: 10.5 }}>{tpl.badge}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
                    {tpl.subtitle}
                  </p>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
                  <div style={{ display: "flex", height: 6, width: 120, borderRadius: 999, overflow: "hidden", background: "rgba(255,255,255,0.06)" }}>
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
                    <Plus size={12} /> Bu Şablonu Ekle
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Profiles List */}
      {data.profiles.length === 0 ? (
        <div className="card">
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Henüz kayıtlı profil yok. Yukarıdan Uzman Şablon Galerisi ile veya sıfırdan oluşturabilirsiniz.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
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

            // Compute Curve Extremes for Quick Glance
            const ecVals = orderedKeys
              .map((k) => Number(rawStages[k]?.ec_max ?? 0))
              .filter((v) => v > 0);
            const vpdVals = orderedKeys
              .map((k) => Number(rawStages[k]?.vpd ?? 0))
              .filter((v) => v > 0);
            const dimVals = orderedKeys
              .map((k) => Number(rawStages[k]?.light_intensity ?? 0))
              .filter((v) => v > 0);
            const ecRange =
              ecVals.length > 0
                ? `${Math.min(...ecVals).toFixed(1)} → ${Math.max(...ecVals).toFixed(1)} mS/cm`
                : "0 mS/cm";
            const vpdRange =
              vpdVals.length > 0
                ? `${Math.min(...vpdVals).toFixed(2)} → ${Math.max(...vpdVals).toFixed(2)} kPa`
                : "—";
            const dimRange =
              dimVals.length > 0 ? `%${Math.min(...dimVals)} → %${Math.max(...dimVals)}` : "%0";

            let cumDay = 1;

            return (
              <div
                key={prof.id}
                className="card"
                style={{
                  display: "grid",
                  gap: 12,
                  padding: "16px 18px",
                  border: prof.inUse ? "1px solid rgba(52, 211, 153, 0.55)" : "1px solid var(--border-subtle)",
                }}
              >
                {/* Top Header Row */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "grid", gap: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 15.5 }}>{prof.name}</strong>
                      {prof.inUse && <span className="pill ok">Aktif Döngüde</span>}
                      <span className="pill info" style={{ fontSize: 11 }}>
                        {PROFILE_TYPE_LABELS[ptype] || ptype} · {method}
                      </span>
                      <span className="pill" style={{ fontSize: 11 }}>
                        {orderedKeys.length} evre · {totalDays} gün
                      </span>
                      {pol.auto_stage_advance && (
                        <span className="pill ok" style={{ fontSize: 10.5 }}>
                          <Zap size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                          Oto-Evre
                        </span>
                      )}
                      {pol.ec_ramp_mode === "linear_ramp" && (
                        <span className="pill info" style={{ fontSize: 10.5 }}>Yumuşak Rampa</span>
                      )}
                      {pol.auto_dimmer_control !== false && (
                        <span className="pill" style={{ fontSize: 10.5 }}>
                          <Sun size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                          Oto-Dimmer
                        </span>
                      )}
                      {pol.auto_climate_setpoints !== false && (
                        <span className="pill" style={{ fontSize: 10.5 }}>
                          <Cpu size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                          Gündüz/Gece İklim
                        </span>
                      )}
                      {recipeStageCount > 0 && (
                        <span className="pill ok" style={{ fontSize: 10.5 }}>
                          <FlaskConical size={10} style={{ marginRight: 3, verticalAlign: -1 }} />
                          {recipeStageCount} Evre Reçeteli
                        </span>
                      )}
                    </div>
                    {raw.description && (
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{raw.description}</div>
                    )}
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
                      <span>
                        <Droplets size={11} style={{ marginRight: 4, verticalAlign: -1, color: "var(--accent-cyan)" }} />
                        EC Eğrisi: <strong>{ecRange}</strong>
                      </span>
                      <span>VPD Eğrisi: <strong>{vpdRange}</strong></span>
                      <span>Işık Dimmer: <strong>{dimRange}</strong></span>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                    {data.hasActiveCycle && !prof.inUse && (
                      <button
                        className="btn btn-sm"
                        onClick={() => onApplyProfileToCycle(prof.id)}
                        title="Aktif döngüye bağla"
                      >
                        <Link2 size={13} /> Döngüye Bağla
                      </button>
                    )}
                    <button className="btn btn-sm btn-primary" onClick={() => onEditProfile(prof.id)}>
                      <Pencil size={13} /> Programı Düzenle
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => onDuplicateProfile(prof)}
                      title="Kopyala"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      className="btn btn-sm"
                      style={{ color: "var(--accent-red)" }}
                      title="Sil"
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

                {/* Proportional Multi-Stage Timeline Bar */}
                <div
                  style={{
                    display: "flex",
                    height: 8,
                    borderRadius: 999,
                    overflow: "hidden",
                    background: "rgba(255,255,255,0.06)",
                    gap: 2,
                  }}
                >
                  {orderedKeys.map((key) => {
                    const s = rawStages[key] || {};
                    const d = Math.max(1, Number(s.planned_days ?? s.days ?? 7));
                    return (
                      <div
                        key={key}
                        style={{ flex: d, background: stageColor(key), borderRadius: 999 }}
                        title={`${stageDisplayLabel(key, s)}: ${d} gün`}
                      />
                    );
                  })}
                </div>

                {/* Stage Tiles Grid */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                    gap: 8,
                  }}
                >
                  {orderedKeys.map((key) => {
                    const s = rawStages[key] || {};
                    const days = Math.max(1, Number(s.planned_days ?? s.days ?? 14));
                    const startD = cumDay;
                    const endD = cumDay + days - 1;
                    cumDay = endD + 1;
                    const label = stageDisplayLabel(key, s);
                    const recCount = Array.isArray(s.nutrient_recipe) ? s.nutrient_recipe.length : 0;
                    const color = stageColor(key);

                    return (
                      <div
                        key={key}
                        style={{
                          padding: "9px 11px",
                          borderRadius: 9,
                          background: "var(--bg-elevated)",
                          border: "1px solid var(--border-subtle)",
                          borderLeft: `3px solid ${color}`,
                          display: "grid",
                          gap: 3,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                          <strong style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {label}
                          </strong>
                          <span style={{ fontSize: 11, fontWeight: 600, color, whiteSpace: "nowrap" }}>
                            {days}g ({startD}–{endD})
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                          ☀ {s.photoperiod ?? 18}s · %{s.light_intensity ?? 75} dimmer
                          {s.co2 ? ` · ${s.co2} ppm` : ""}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {s.day_temperature ?? "—"}°/{s.night_temperature ?? "—"}°C · %{s.humidity ?? "—"} · VPD {s.vpd ?? "—"}
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "var(--text-muted)" }}>
                          <span>
                            pH {s.ph_min ?? 0}–{s.ph_max ?? 0} · EC {s.ec_min ?? 0}–{s.ec_max ?? 0}
                          </span>
                          {recCount > 0 && (
                            <span style={{ color: "var(--accent-green)", fontWeight: 600 }}>{recCount} besin</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
