import { Copy, Link2, Pencil, Plus, Sliders, Trash2 } from "lucide-react";
import type { GrowOsState } from "../types";
import { PROFILE_STAGE_DEFS, stageDisplayLabel } from "./ProfileEditorView";

interface Props {
  data: GrowOsState;
  onNewProfile: () => void;
  onEditProfile: (profileId: string) => void;
  onDuplicateProfile: (prof: GrowOsState["profiles"][number]) => void;
  onDeleteProfile: (profileId: string) => void;
  onApplyProfileToCycle: (profileId: string) => void;
}

export function ProfilesView({
  data,
  onNewProfile,
  onEditProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onApplyProfileToCycle,
}: Props) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <h3>
              <Sliders size={16} style={{ color: "var(--accent-green)" }} />
              Yetiştirme Profilleri ({data.profiles.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
              Evre sırası, gün planı, iklim/VPD, pH/EC ve fotoperiyot hedef şablonları
            </p>
          </div>
          <button className="btn btn-sm btn-primary" onClick={onNewProfile}>
            <Plus size={14} /> Yeni Profil Oluştur
          </button>
        </div>

        {data.profiles.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Henüz kayıtlı profil yok.</p>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {data.profiles.map((prof) => {
              const rawStages = (prof.raw?.stages || {}) as Record<string, Record<string, any>>;
              const rawOrder: string[] = Array.isArray(prof.raw?.stage_order)
                ? prof.raw.stage_order.map(String)
                : PROFILE_STAGE_DEFS.map((d) => d.key);
              const orderedKeys = Array.from(new Set([...rawOrder, ...Object.keys(rawStages)])).filter(
                (k) => rawStages[k] && rawStages[k]?.enabled !== false
              );
              const totalDays = orderedKeys.reduce(
                (acc, k) => acc + Number(rawStages[k]?.planned_days ?? rawStages[k]?.days ?? 14),
                0
              );
              return (
                <div
                  key={prof.id}
                  style={{
                    display: "grid",
                    gap: 12,
                    padding: "16px 18px",
                    borderRadius: 12,
                    background: "var(--bg-elevated)",
                    border: prof.inUse
                      ? "1px solid rgba(52, 211, 153, 0.45)"
                      : "1px solid var(--border-subtle)",
                  }}
                >
                  {/* Üst satır: Başlık + Rozetler solda, Tek satır sabit butonlar sağda */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
                      <strong style={{ fontSize: 15 }}>{prof.name}</strong>
                      {prof.inUse && <span className="pill ok">Aktif Döngüde</span>}
                      <span className="pill">
                        {orderedKeys.length} evre · {totalDays} gün
                      </span>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        alignItems: "center",
                        flexShrink: 0,
                        flexWrap: "nowrap",
                      }}
                    >
                      {data.hasActiveCycle && !prof.inUse && (
                        <button
                          className="btn btn-sm"
                          onClick={() => onApplyProfileToCycle(prof.id)}
                          title="Aktif döngüye bağla"
                          style={{ whiteSpace: "nowrap" }}
                        >
                          <Link2 size={13} /> Döngüye Bağla
                        </button>
                      )}
                      <button
                        className="btn btn-sm"
                        onClick={() => onEditProfile(prof.id)}
                        style={{ whiteSpace: "nowrap" }}
                      >
                        <Pencil size={13} /> Düzenle
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => onDuplicateProfile(prof)}
                        title="Kopyala"
                        aria-label="Profili kopyala"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        className="btn btn-sm"
                        style={{ color: "var(--accent-red)" }}
                        title="Sil"
                        aria-label="Profili sil"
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

                  {/* Alt satır: Düzenli, hizalı evre ızgarası */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
                      gap: 8,
                    }}
                  >
                    {orderedKeys.map((key) => {
                      const s = rawStages[key] || {};
                      const days = s.planned_days ?? s.days ?? 14;
                      const label = stageDisplayLabel(key, s);
                      return (
                        <div
                          key={key}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: "var(--bg-card)",
                            border: "1px solid var(--border-subtle)",
                            display: "grid",
                            gap: 2,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              fontSize: 12,
                              fontWeight: 600,
                              color: "var(--text-primary)",
                            }}
                          >
                            <span>{label}</span>
                            <span style={{ color: "var(--accent-green)", fontSize: 11 }} className="tabular">
                              {days}g · {s.photoperiod ?? 18}s
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }} className="tabular">
                            {s.day_temperature ?? "—"}°C · %{s.humidity ?? "—"} · VPD {s.vpd ?? "—"}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }} className="tabular">
                            pH {s.ph_min ?? "—"}–{s.ph_max ?? "—"} · EC {s.ec_min ?? "—"}–{s.ec_max ?? "—"}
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
    </div>
  );
}
