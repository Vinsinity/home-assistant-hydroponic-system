import { Copy, Link2, Pencil, Plus, Sliders, Trash2 } from "lucide-react";
import type { GrowOsState } from "../types";
import { PROFILE_STAGE_DEFS } from "./ProfileEditorView";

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
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h3>
              <Sliders size={16} style={{ color: "var(--accent-green)" }} />
              Yetiştirme Profilleri ({data.profiles.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
              Her profil; evre sırası, gün planı, iklim/VPD, pH/EC ve fotoperiyot hedeflerini bağımsız şablon olarak saklar.
            </p>
          </div>
          <button className="btn btn-sm btn-primary" onClick={onNewProfile}>
            <Plus size={14} /> Yeni Profil Oluştur
          </button>
        </div>

        {data.profiles.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Henüz kayıtlı profil yok.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {data.profiles.map((prof) => {
              const rawStages = (prof.raw?.stages || {}) as Record<string, Record<string, any>>;
              const activeStages = PROFILE_STAGE_DEFS.filter((d) => rawStages[d.key]?.enabled !== false);
              const totalDays = activeStages.reduce(
                (acc, d) => acc + Number(rawStages[d.key]?.planned_days ?? rawStages[d.key]?.days ?? d.defaultDays),
                0
              );
              return (
                <div
                  key={prof.id}
                  className="list-row"
                  style={{
                    alignItems: "center",
                    padding: "14px 16px",
                    borderRadius: 10,
                    background: "var(--bg-elevated)",
                    border: prof.inUse ? "1px solid rgba(52, 211, 153, 0.45)" : "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 14.5 }}>{prof.name}</strong>
                      {prof.inUse && <span className="pill ok">Aktif Döngüde</span>}
                      <span className="pill">
                        {activeStages.length} evre · {totalDays} gün
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {activeStages.map((d) => {
                        const s = rawStages[d.key] || {};
                        const days = s.planned_days ?? s.days ?? d.defaultDays;
                        return (
                          <span
                            key={d.key}
                            style={{
                              fontSize: 11.5,
                              padding: "2px 8px",
                              borderRadius: 6,
                              background: "var(--bg-card)",
                              color: "var(--text-secondary)",
                            }}
                            className="tabular"
                          >
                            {d.short}: {days}g · {s.day_temperature ?? "—"}°C · %{s.humidity ?? "—"} · EC {s.ec_min ?? "—"}–{s.ec_max ?? "—"}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    {data.hasActiveCycle && !prof.inUse && (
                      <button
                        className="btn btn-sm"
                        onClick={() => onApplyProfileToCycle(prof.id)}
                        title="Aktif döngüye uygula"
                      >
                        <Link2 size={12} /> Döngüye Bağla
                      </button>
                    )}
                    <button className="btn btn-sm btn-primary" onClick={() => onEditProfile(prof.id)}>
                      <Pencil size={12} /> Düzenle
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => onDuplicateProfile(prof)}
                      title="Bu profili kopyalayarak yeni profil oluştur"
                    >
                      <Copy size={12} />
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
