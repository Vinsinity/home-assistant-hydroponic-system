import { useEffect, useState } from "react";
import { ArrowLeft, Calendar, ExternalLink, Leaf, Link2, Save, Shield, Sprout, Thermometer } from "lucide-react";
import type { GeneticItem, GrowOsState } from "../types";

interface Props {
  cultivar: GeneticItem | null;
  data: GrowOsState;
  onBack: () => void;
  onSaveCultivar: (cultivar: Record<string, any>) => void;
  onApplyProfileToCycle?: (id: string) => void;
}

const TRAINING_OPTIONS = [
  "LST",
  "Topping",
  "FIM",
  "SCROG",
  "SOG",
  "Main-Lining",
  "Lollipopping",
  "Defoliation",
];

export function GeneticDetailView({
  cultivar,
  data,
  onBack,
  onSaveCultivar,
  onApplyProfileToCycle,
}: Props) {
  const [cGrowthType, setCGrowthType] = useState("photoperiod");
  const [cDominance, setCDominance] = useState("");
  const [cLineage, setCLineage] = useState("");
  const [cThc, setCThc] = useState("");
  const [cCbd, setCCbd] = useState("");
  const [cTerpenes, setCTerpenes] = useState("");
  const [cAroma, setCAroma] = useState("");

  const [cGermDays, setCGermDays] = useState("7");
  const [cVegDays, setCVegDays] = useState("28");
  const [cFlowerDays, setCFlowerDays] = useState("56");
  const [cFlushDays, setCFlushDays] = useState("7");
  const [cTotalDays, setCTotalDays] = useState("90");

  const [cEcSens, setCEcSens] = useState<"low" | "medium" | "high">("medium");
  const [cMaxEc, setCMaxEc] = useState("2.0");
  const [cPhRange, setCPhRange] = useState("5.7 - 6.1");
  const [cTempRange, setCTempRange] = useState("23 - 26 °C");
  const [cRhRange, setCRhRange] = useState("45 - 65 %");
  const [cVpdRange, setCVpdRange] = useState("1.0 - 1.4 kPa");
  const [cStretch, setCStretch] = useState<"low" | "medium" | "high">("medium");
  const [cHeightCm, setCHeightCm] = useState("90 - 140 cm");

  const [cTraining, setCTraining] = useState<string[]>([]);
  const [cPpfd, setCPpfd] = useState("750 - 950 µmol/m²/s");
  const [cMoldRes, setCMoldRes] = useState<"low" | "medium" | "high">("medium");
  const [cYieldEst, setCYieldEst] = useState("450 - 600 g/m²");
  const [cAutoStage, setCAutoStage] = useState(false);

  const [cProfileId, setCProfileId] = useState("");
  const [cRefUrl, setCRefUrl] = useState("");
  const [cNotes, setCNotes] = useState("");

  useEffect(() => {
    if (!cultivar) return;
    const raw = cultivar.raw || {};
    const isAuto = cultivar.type === "Autoflower";
    setCGrowthType(isAuto ? "autoflower" : "photoperiod");
    setCDominance(cultivar.dominance || "");
    setCLineage(String(raw.lineage || ""));
    setCThc(String(raw.thc_pct || ""));
    setCCbd(String(raw.cbd_pct || ""));
    setCTerpenes(String(raw.terpenes || ""));
    setCAroma(String(raw.aroma || ""));

    setCGermDays(String(raw.germination_days ?? (isAuto ? 5 : 7)));
    setCVegDays(String(cultivar.vegDays ?? (isAuto ? 14 : 28)));
    setCFlowerDays(String(cultivar.floweringDays ?? (isAuto ? 45 : 56)));
    setCFlushDays(String(raw.flush_days ?? 7));
    setCTotalDays(String(cultivar.totalDays ?? (isAuto ? 75 : 90)));

    setCEcSens(cultivar.ecSensitivity || "medium");
    setCMaxEc(String(raw.max_ec || (cultivar.ecSensitivity === "low" ? "1.5" : cultivar.ecSensitivity === "high" ? "2.4" : "2.0")));
    setCPhRange(String(raw.ph_range || "5.7 - 6.1"));
    setCTempRange(String(raw.temp_range || "23 - 26 °C"));
    setCRhRange(String(raw.rh_range || "45 - 65 %"));
    setCVpdRange(String(raw.vpd_range || "1.0 - 1.4 kPa"));
    setCStretch(cultivar.stretchFactor || "medium");
    setCHeightCm(String(raw.height_cm || (isAuto ? "70 - 110 cm" : "100 - 150 cm")));

    setCTraining(Array.isArray(raw.training_methods) ? raw.training_methods : []);
    setCPpfd(String(raw.ppfd_target || "750 - 950 µmol/m²/s"));
    setCMoldRes((raw.mold_resistance as "low" | "medium" | "high") || "medium");
    setCYieldEst(String(raw.yield_estimate || "450 - 600 g/m²"));
    setCAutoStage(cultivar.autoStageProgression ?? isAuto);

    setCProfileId(cultivar.recommendedProfileId || "");
    setCRefUrl(cultivar.referenceUrl || String(raw.reference_url || ""));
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
  const gN = Math.max(0, Number(cGermDays) || 0);
  const vN = Math.max(0, Number(cVegDays) || 0);
  const fN = Math.max(0, Number(cFlowerDays) || 0);
  const flN = Math.max(0, Number(cFlushDays) || 0);
  const sumDays = Math.max(1, gN + vN + fN + flN);

  const toggleTraining = (method: string) => {
    setCTraining((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  };

  const handleSave = () => {
    onSaveCultivar({
      ...(cultivar.raw || {}),
      id: cultivar.id,
      name: cultivar.name,
      breeder_id: cultivar.breederId || cultivar.raw?.breeder_id || "",
      growth_type: cGrowthType,
      dominance: cDominance,
      lineage: cLineage,
      thc_pct: cThc,
      cbd_pct: cCbd,
      terpenes: cTerpenes,
      aroma: cAroma,
      germination_days: Number(cGermDays) || 7,
      veg_days: Number(cVegDays) || 28,
      flowering_days: Number(cFlowerDays) || 56,
      flush_days: Number(cFlushDays) || 7,
      total_days: Number(cTotalDays) || 90,
      ec_sensitivity: cEcSens,
      max_ec: cMaxEc,
      ph_range: cPhRange,
      temp_range: cTempRange,
      rh_range: cRhRange,
      vpd_range: cVpdRange,
      stretch_factor: cStretch,
      height_cm: cHeightCm,
      training_methods: cTraining,
      ppfd_target: cPpfd,
      mold_resistance: cMoldRes,
      yield_estimate: cYieldEst,
      auto_stage_progression: cAutoStage,
      recommended_profile_id: cProfileId,
      reference_url: cRefUrl,
      notes: cNotes,
    });
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Header Bar */}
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
              {cDominance && <span className="pill">{cDominance}</span>}
              {cultivar.inUse && <span className="pill ok">Aktif Döngüde</span>}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {cultivar.breeder} · Agronomik Kimlik, İklim/EC Limitleri, Eğitim &amp; Profil Eşleştirme
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {cRefUrl && (
            <a className="btn btn-sm" href={cRefUrl} target="_blank" rel="noreferrer">
              <ExternalLink size={13} /> Üretici Sayfası
            </a>
          )}
          <button className="btn btn-primary" onClick={handleSave}>
            <Save size={14} /> Değişiklikleri Kaydet
          </button>
        </div>
      </div>

      {/* Stage Timeline Bar */}
      <div className="card" style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <strong style={{ fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }}>
            <Calendar size={15} style={{ color: "var(--accent-cyan)" }} />
            Yaşam Döngüsü Zaman Çizelgesi ({sumDays} gün planlı)
          </strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11.5 }}>
            <span className="pill">Çimlenme {gN}g</span>
            <span className="pill ok">Veg {vN}g</span>
            <span className="pill warn">Çiçeklenme {fN}g</span>
            <span className="pill info">Flush {flN}g</span>
          </div>
        </div>
        <div style={{ display: "flex", height: 10, borderRadius: 999, overflow: "hidden", background: "rgba(255,255,255,0.06)" }}>
          <div style={{ width: `${(gN / sumDays) * 100}%`, background: "#94a3b8" }} title={`Çimlenme: ${gN}g`} />
          <div style={{ width: `${(vN / sumDays) * 100}%`, background: "var(--accent-green)" }} title={`Veg: ${vN}g`} />
          <div style={{ width: `${(fN / sumDays) * 100}%`, background: "var(--accent-amber)" }} title={`Çiçeklenme: ${fN}g`} />
          <div style={{ width: `${(flN / sumDays) * 100}%`, background: "var(--accent-cyan)" }} title={`Flush: ${flN}g`} />
        </div>
      </div>

      <div className="grid-equal-2">
        {/* Card 1: Kimlik, Soy Ağacı & Kemotip */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <Sprout size={15} style={{ color: "var(--accent-green)" }} />
              Genetik Kimlik, Soy Ağacı &amp; Kemotip
            </h3>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Genetik Tipi
              <select className="input" value={cGrowthType} onChange={(e) => setCGrowthType(e.target.value)}>
                <option value="photoperiod">Photoperiod</option>
                <option value="autoflower">Autoflower</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Dominans
              <input
                className="input"
                value={cDominance}
                onChange={(e) => setCDominance(e.target.value)}
                placeholder="Örn: Indica %70 / Sativa %30"
              />
            </label>
          </div>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Soy Ağacı / Ebeveynler (Lineage)
            <input
              className="input"
              value={cLineage}
              onChange={(e) => setCLineage(e.target.value)}
              placeholder="Örn: Afghani #1 × Northern Lights"
            />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              THC Oranı (%)
              <input className="input" value={cThc} onChange={(e) => setCThc(e.target.value)} placeholder="Örn: 22 - 26%" />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              CBD Oranı (%)
              <input className="input" value={cCbd} onChange={(e) => setCCbd(e.target.value)} placeholder="Örn: < 1%" />
            </label>
          </div>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Baskın Terpen Profili
            <input
              className="input"
              value={cTerpenes}
              onChange={(e) => setCTerpenes(e.target.value)}
              placeholder="Örn: Myrcene, Caryophyllene, Limonene"
            />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Aroma &amp; Fenotip Karakteri
            <input
              className="input"
              value={cAroma}
              onChange={(e) => setCAroma(e.target.value)}
              placeholder="Örn: Topraksı, çam, baharatlı, yoğun reçineli"
            />
          </label>
        </div>

        {/* Card 2: Büyüme Süreleri & Fizyolojik Eşikler */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <Thermometer size={15} style={{ color: "var(--accent-cyan)" }} />
              Evre Süreleri &amp; Fizyolojik / İklim Eşikleri
            </h3>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Çimlenme (g)
              <input className="input" type="number" min={0} max={30} value={cGermDays} onChange={(e) => setCGermDays(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Veg (g)
              <input className="input" type="number" min={1} max={180} value={cVegDays} onChange={(e) => setCVegDays(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Bloom (g)
              <input className="input" type="number" min={14} max={180} value={cFlowerDays} onChange={(e) => setCFlowerDays(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Flush (g)
              <input className="input" type="number" min={0} max={30} value={cFlushDays} onChange={(e) => setCFlushDays(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Toplam (g)
              <input className="input" type="number" min={30} max={365} value={cTotalDays} onChange={(e) => setCTotalDays(e.target.value)} />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              EC Hassasiyeti
              <select className="input" value={cEcSens} onChange={(e) => setCEcSens(e.target.value as "low" | "medium" | "high")}>
                <option value="low">Düşük (Hassas)</option>
                <option value="medium">Orta (Standart)</option>
                <option value="high">Yüksek (Ağır Beslenen)</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Maks. Güvenli EC (mS/cm)
              <input className="input" value={cMaxEc} onChange={(e) => setCMaxEc(e.target.value)} placeholder="Örn: 2.0" />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Hedef pH Aralığı
              <input className="input" value={cPhRange} onChange={(e) => setCPhRange(e.target.value)} placeholder="5.7 - 6.1" />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              İdeal Sıcaklık Bandı
              <input className="input" value={cTempRange} onChange={(e) => setCTempRange(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              İdeal Nem Bandı
              <input className="input" value={cRhRange} onChange={(e) => setCRhRange(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Hedef VPD Bandı
              <input className="input" value={cVpdRange} onChange={(e) => setCVpdRange(e.target.value)} />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Stretch (Uzama)
              <select className="input" value={cStretch} onChange={(e) => setCStretch(e.target.value as "low" | "medium" | "high")}>
                <option value="low">Düşük (&lt;1.5x)</option>
                <option value="medium">Orta (1.5–2x)</option>
                <option value="high">Yüksek (&gt;2x)</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Boy Potansiyeli (cm)
              <input className="input" value={cHeightCm} onChange={(e) => setCHeightCm(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Otonom Evre Geçişi
              <select className="input" value={cAutoStage ? "yes" : "no"} onChange={(e) => setCAutoStage(e.target.value === "yes")}>
                <option value="yes">Açık (Gün/Yaş Bazlı)</option>
                <option value="no">Kapalı (Manuel / Işık)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Card 3: Eğitim, Işık & Verim Stratejisi */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <Shield size={15} style={{ color: "var(--accent-amber)" }} />
              Eğitim Teknikleri, Işık &amp; Verim Stratejisi
            </h3>
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Önerilen Eğitim / Budama Teknikleri</span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {TRAINING_OPTIONS.map((m) => {
                const active = cTraining.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                    onClick={() => toggleTraining(m)}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              PPFD Toleransı
              <input className="input" value={cPpfd} onChange={(e) => setCPpfd(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Küf / Nem Direnci
              <select className="input" value={cMoldRes} onChange={(e) => setCMoldRes(e.target.value as "low" | "medium" | "high")}>
                <option value="low">Düşük (Sıkı Havalandırma)</option>
                <option value="medium">Orta</option>
                <option value="high">Yüksek (Dayanıklı)</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Tahmini Verim
              <input className="input" value={cYieldEst} onChange={(e) => setCYieldEst(e.target.value)} />
            </label>
          </div>
        </div>

        {/* Card 4: Profil Eşleştirme & Notlar */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>Yetiştirme Profili Eşleştirme &amp; Notlar</h3>
          </div>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Önerilen / Bağlı Yetiştirme Profili
            <select className="input" value={cProfileId} onChange={(e) => setCProfileId(e.target.value)}>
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
                  <button className="btn btn-sm" onClick={() => onApplyProfileToCycle?.(selectedProfile.id)}>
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
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Üretici Referans URL
            <input
              className="input"
              value={cRefUrl}
              onChange={(e) => setCRefUrl(e.target.value)}
              placeholder="https://..."
            />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Genetik &amp; Fenotip Notları
            <textarea
              className="input"
              rows={3}
              style={{ resize: "vertical" }}
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="Örn: Yüksek EC toleranslı, 3. haftada budama önerilir..."
            />
          </label>
        </div>
      </div>
    </div>
  );
}
