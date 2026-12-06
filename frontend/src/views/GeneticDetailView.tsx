import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Leaf, Link2, Save } from "lucide-react";
import type { GeneticItem, GrowOsState } from "../types";

interface Props {
  cultivar: GeneticItem | null;
  data: GrowOsState;
  onBack: () => void;
  onSaveCultivar: (cultivar: Record<string, any>) => void;
  onApplyProfileToCycle?: (id: string) => void;
}

export function GeneticDetailView({
  cultivar,
  data,
  onBack,
  onSaveCultivar,
  onApplyProfileToCycle,
}: Props) {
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

  useEffect(() => {
    if (!cultivar) return;
    setCGrowthType(cultivar.type === "Autoflower" ? "autoflower" : "photoperiod");
    setCDominance(cultivar.dominance || "");
    setCEcSens(cultivar.ecSensitivity || "medium");
    setCStretch(cultivar.stretchFactor || "medium");
    setCAutoStage(cultivar.autoStageProgression ?? cultivar.type === "Autoflower");
    setCVegDays(String(cultivar.vegDays ?? (cultivar.type === "Autoflower" ? 14 : 28)));
    setCFlowerDays(String(cultivar.floweringDays ?? (cultivar.type === "Autoflower" ? 45 : 56)));
    setCTotalDays(String(cultivar.totalDays ?? (cultivar.type === "Autoflower" ? 75 : 90)));
    setCProfileId(cultivar.recommendedProfileId || "");
    setCNotes(cultivar.notes || "");
  }, [cultivar]);

  if (!cultivar) {
    return (
      <div className="card" style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Genetik Bulunamadı</h3>
          <button className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Genetiklere Dön
          </button>
        </div>
        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
          Seçili genetik yükleniyor veya katalogda bulunamadı.
        </p>
      </div>
    );
  }

  const selectedProfile = data.profiles.find((p) => p.id === cProfileId);

  const handleSave = () => {
    onSaveCultivar({
      ...(cultivar.raw || {}),
      id: cultivar.id,
      name: cultivar.name,
      breeder_id: cultivar.breederId || cultivar.raw?.breeder_id || "",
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
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div
        className="card"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Genetiklere Dön
          </button>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Leaf size={16} style={{ color: "var(--accent-green)" }} />
              <strong style={{ fontSize: 16 }}>{cultivar.name}</strong>
              <span className={`pill ${cGrowthType === "autoflower" ? "ok" : "info"}`}>
                {cGrowthType === "autoflower" ? "Autoflower" : "Photoperiod"}
              </span>
              {cultivar.inUse && <span className="pill ok">Aktif Döngüde</span>}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {cultivar.breeder} · Büyüme süresi, EC hassasiyeti ve yetiştirme profili eşleştirmesi
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {cultivar.referenceUrl && (
            <a
              className="btn btn-sm"
              href={cultivar.referenceUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={13} /> Üretici Sayfası
            </a>
          )}
          <button className="btn btn-primary" onClick={handleSave}>
            <Save size={14} /> Değişiklikleri Kaydet
          </button>
        </div>
      </div>

      <div className="grid-equal-2">
        <div className="card" style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div className="card-head">
            <h3>Genetik Özellikleri &amp; Süre Planı</h3>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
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

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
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

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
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
        </div>

        <div className="card" style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div className="card-head">
            <h3>Yetiştirme Profili Eşleştirme &amp; Notlar</h3>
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

          {selectedProfile && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid var(--border-subtle)",
                background: "rgba(255,255,255,0.02)",
                display: "grid",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 13 }}>{selectedProfile.name}</strong>
                {data.hasActiveCycle && (
                  <button
                    className="btn btn-sm"
                    onClick={() => onApplyProfileToCycle?.(selectedProfile.id)}
                  >
                    <Link2 size={12} /> Aktif Döngüye Bağla
                  </button>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Yöntem: {selectedProfile.method} · Sıcaklık: {selectedProfile.tempTarget} · Nem: {selectedProfile.rhTarget}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                VPD: {selectedProfile.vpdTarget} · pH: {selectedProfile.phTarget} · EC: {selectedProfile.ecTarget}
              </div>
            </div>
          )}

          <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
            Genetik Notları
            <textarea
              className="input"
              rows={4}
              style={{ resize: "vertical" }}
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="Örn: Yüksek EC toleranslı, LST / SCROG önerilir..."
            />
          </label>
        </div>
      </div>
    </div>
  );
}
