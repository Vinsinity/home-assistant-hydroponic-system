import { useEffect, useState } from "react";
import { ArrowLeft, Atom, Beaker, ExternalLink, FlaskConical, Package, Plus, Save, ShieldAlert, Trash2 } from "lucide-react";
import type { GrowOsState, NutrientCatalogItem } from "../types";

interface Props {
  nutrient: NutrientCatalogItem | null;
  data: GrowOsState;
  onBack: () => void;
  onToggleNutrientInventory: (id: string) => void;
  onSaveLabProfile: (nutrientId: string, lab: Record<string, any>) => void;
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
};

const PHASE_LABELS: Record<string, string> = {
  all: "Tüm Evreler",
  germination: "Çimlenme",
  early_veg: "Erken Veg",
  veg: "Veg (Büyüme)",
  bloom: "Bloom (Çiçeklenme)",
  harvest: "Hasat / Flush",
};

export function NutrientDetailView({
  nutrient,
  data,
  onBack,
  onToggleNutrientInventory,
  onSaveLabProfile,
}: Props) {
  const [npk, setNpk] = useState("");
  const [nPct, setNPct] = useState("");
  const [pPct, setPPct] = useState("");
  const [kPct, setKPct] = useState("");
  const [caPct, setCaPct] = useState("");
  const [mgPct, setMgPct] = useState("");
  const [sPct, setSPct] = useState("");
  const [siPct, setSiPct] = useState("");

  const [fePct, setFePct] = useState("");
  const [mnPct, setMnPct] = useState("");
  const [znPct, setZnPct] = useState("");
  const [cuPct, setCuPct] = useState("");
  const [bPct, setBPct] = useState("");
  const [moPct, setMoPct] = useState("");
  const [chelation, setChelation] = useState("EDTA");

  const [density, setDensity] = useState("1.05");
  const [ecPerMlL, setEcPerMlL] = useState("0.15");
  const [phDirection, setPhDirection] = useState("neutral");
  const [phShift, setPhShift] = useState("±0.05");
  const [solubility, setSolubility] = useState("full");
  const [biofilmRisk, setBiofilmRisk] = useState("low");

  const [doseMin, setDoseMin] = useState("1.0");
  const [doseMax, setDoseMax] = useState("4.0");
  const [mixOrder, setMixOrder] = useState("3");
  const [h2o2Compat, setH2o2Compat] = useState("compatible");
  const [precipWarning, setPrecipWarning] = useState("");
  const [storageInfo, setStorageInfo] = useState("15 - 25 °C · Karanlık, ağzı kapalı");
  const [labNotes, setLabNotes] = useState("");

  useEffect(() => {
    if (!nutrient) return;
    const lab = nutrient.lab || {};
    setNpk(String(lab.npk ?? nutrient.npk ?? ""));
    setNPct(String(lab.n_pct ?? ""));
    setPPct(String(lab.p_pct ?? ""));
    setKPct(String(lab.k_pct ?? ""));
    setCaPct(String(lab.ca_pct ?? ""));
    setMgPct(String(lab.mg_pct ?? ""));
    setSPct(String(lab.s_pct ?? ""));
    setSiPct(String(lab.si_pct ?? ""));

    setFePct(String(lab.fe_pct ?? ""));
    setMnPct(String(lab.mn_pct ?? ""));
    setZnPct(String(lab.zn_pct ?? ""));
    setCuPct(String(lab.cu_pct ?? ""));
    setBPct(String(lab.b_pct ?? ""));
    setMoPct(String(lab.mo_pct ?? ""));
    setChelation(String(lab.chelation ?? (nutrient.input_type === "organic" ? "organic" : "EDTA")));

    setDensity(String(lab.density_g_ml ?? "1.05"));
    setEcPerMlL(String(lab.ec_per_ml_l ?? "0.15"));
    setPhDirection(String(lab.ph_direction ?? (nutrient.category === "ph" ? "acidic" : "neutral")));
    setPhShift(String(lab.ph_shift ?? "±0.05"));
    setSolubility(String(lab.solubility ?? (nutrient.form === "liquid" ? "full" : "medium")));
    setBiofilmRisk(String(lab.biofilm_risk ?? (nutrient.input_type === "organic" ? "high" : "low")));

    setDoseMin(String(lab.dose_min_ml_l ?? "1.0"));
    setDoseMax(String(lab.dose_max_ml_l ?? "4.0"));
    setMixOrder(String(lab.mix_order ?? (nutrient.category === "ph" ? "7" : nutrient.category === "base" ? "3" : "5")));
    setH2o2Compat(String(lab.h2o2_compat ?? (nutrient.category === "biostimulant" || nutrient.input_type === "organic" ? "incompatible" : "compatible")));
    setPrecipWarning(String(lab.precip_warning ?? ""));
    setStorageInfo(String(lab.storage_info ?? "15 - 25 °C · Karanlık, ağzı kapalı"));
    setLabNotes(String(lab.lab_notes ?? ""));
  }, [nutrient]);

  if (!nutrient) {
    return (
      <div className="card" style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Besin Ürünü Bulunamadı</h3>
          <button className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Kataloğa Dön
          </button>
        </div>
        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
          Seçili besin ürünü yükleniyor veya katalogda bulunamadı.
        </p>
      </div>
    );
  }

  const usedInPrograms = data.nutrientPrograms.filter(
    (pr) => pr.coreProductIds.includes(nutrient.id) || pr.optionalProductIds.includes(nutrient.id)
  );

  const handleSave = () => {
    onSaveLabProfile(nutrient.id, {
      npk,
      n_pct: nPct,
      p_pct: pPct,
      k_pct: kPct,
      ca_pct: caPct,
      mg_pct: mgPct,
      s_pct: sPct,
      si_pct: siPct,
      fe_pct: fePct,
      mn_pct: mnPct,
      zn_pct: znPct,
      cu_pct: cuPct,
      b_pct: bPct,
      mo_pct: moPct,
      chelation,
      density_g_ml: density,
      ec_per_ml_l: ecPerMlL,
      ph_direction: phDirection,
      ph_shift: phShift,
      solubility,
      biofilm_risk: biofilmRisk,
      dose_min_ml_l: doseMin,
      dose_max_ml_l: doseMax,
      mix_order: mixOrder,
      h2o2_compat: h2o2Compat,
      precip_warning: precipWarning,
      storage_info: storageInfo,
      lab_notes: labNotes,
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
            <ArrowLeft size={14} /> Kataloğa Dön
          </button>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <FlaskConical size={16} style={{ color: "var(--accent-green)" }} />
              <strong style={{ fontSize: 16 }}>{nutrient.name}</strong>
              {nutrient.part && <span className="pill info">Part {nutrient.part}</span>}
              <span className="pill">{CATEGORY_LABELS[nutrient.category] || nutrient.category}</span>
              <span className="pill info">{PHASE_LABELS[nutrient.phase || "all"] || nutrient.phase || "Tüm Evreler"}</span>
              {nutrient.input_type && (
                <span className="pill ok">
                  {nutrient.input_type === "mineral" ? "Mineral" : nutrient.input_type === "organic" ? "Organik" : nutrient.input_type}
                </span>
              )}
              {nutrient.inInventory && <span className="pill ok">Envanterde</span>}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {nutrient.brand}{nutrient.line ? ` · ${nutrient.line}` : ""}{nutrient.medium ? ` · Ortam: ${nutrient.medium}` : ""}{nutrient.verified_on ? ` · Doğrulama: ${nutrient.verified_on}` : ""}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {nutrient.source_url && (
            <a className="btn btn-sm" href={nutrient.source_url} target="_blank" rel="noreferrer">
              <ExternalLink size={13} /> Üretici Kaynağı
            </a>
          )}
          <button
            className={`btn btn-sm ${nutrient.inInventory ? "" : "btn-primary"}`}
            style={nutrient.inInventory ? { color: "var(--accent-red)" } : undefined}
            onClick={() => onToggleNutrientInventory(nutrient.id)}
          >
            {nutrient.inInventory ? (
              <>
                <Trash2 size={13} /> Envanterden Çıkar
              </>
            ) : (
              <>
                <Plus size={13} /> Envantere Ekle
              </>
            )}
          </button>
          <button className="btn btn-primary" onClick={handleSave}>
            <Save size={14} /> Lab Profilini Kaydet
          </button>
        </div>
      </div>

      {nutrient.description && (
        <div className="card" style={{ padding: "12px 16px", fontSize: 13, color: "var(--text-secondary)" }}>
          {nutrient.description}
        </div>
      )}

      <div className="grid-equal-2">
        {/* Card 1: Makro, Sekonder & Mikro Element Analizi */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <Atom size={15} style={{ color: "var(--accent-green)" }} />
              Makro, Sekonder &amp; Mikro Element Analizi (% w/w)
            </h3>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 1fr", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Etiket NPK
              <input className="input" value={npk} onChange={(e) => setNpk(e.target.value)} placeholder="Örn: 4-0-1" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              N (%)
              <input className="input" value={nPct} onChange={(e) => setNPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              P₂O₅ (%)
              <input className="input" value={pPct} onChange={(e) => setPPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              K₂O (%)
              <input className="input" value={kPct} onChange={(e) => setKPct(e.target.value)} placeholder="0.0" />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Ca (%)
              <input className="input" value={caPct} onChange={(e) => setCaPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Mg (%)
              <input className="input" value={mgPct} onChange={(e) => setMgPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              S (%)
              <input className="input" value={sPct} onChange={(e) => setSPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--text-secondary)" }}>
              Si (%)
              <input className="input" value={siPct} onChange={(e) => setSiPct(e.target.value)} placeholder="0.0" />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
              Fe (%)
              <input className="input" value={fePct} onChange={(e) => setFePct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
              Mn (%)
              <input className="input" value={mnPct} onChange={(e) => setMnPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
              Zn (%)
              <input className="input" value={znPct} onChange={(e) => setZnPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
              Cu (%)
              <input className="input" value={cuPct} onChange={(e) => setCuPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
              B (%)
              <input className="input" value={bPct} onChange={(e) => setBPct(e.target.value)} placeholder="0.0" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--text-secondary)" }}>
              Mo (%)
              <input className="input" value={moPct} onChange={(e) => setMoPct(e.target.value)} placeholder="0.0" />
            </label>
          </div>

          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Şelat / Kompleks Yapısı
            <select className="input" value={chelation} onChange={(e) => setChelation(e.target.value)}>
              <option value="EDTA">EDTA Şelatlı (Standart pH 4.0–6.5)</option>
              <option value="DTPA">DTPA Şelatlı (Geniş pH 4.0–7.5)</option>
              <option value="EDDHA">EDDHA Şelatlı (Yüksek pH Stabil)</option>
              <option value="amino">Amino Asit / Glisinat Şelatlı</option>
              <option value="organic">Organik / Hümik-Fülvik Kompleks</option>
              <option value="none">Şelatsız / İnorganik Tuz</option>
            </select>
          </label>
        </div>

        {/* Card 2: Kimyasal & Fiziksel Lab Parametreleri */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <Beaker size={15} style={{ color: "var(--accent-cyan)" }} />
              Kimyasal &amp; Fiziksel Laboratuvar Parametreleri
            </h3>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Özgül Ağırlık / Yoğunluk (g/mL)
              <input className="input" value={density} onChange={(e) => setDensity(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              EC Katkısı (1 mL/L → +mS/cm)
              <input className="input" value={ecPerMlL} onChange={(e) => setEcPerMlL(e.target.value)} />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              pH Etkisi
              <select className="input" value={phDirection} onChange={(e) => setPhDirection(e.target.value)}>
                <option value="acidic">Asidik (pH Düşürür)</option>
                <option value="neutral">Nötr / Tamponlu</option>
                <option value="basic">Bazik (pH Yükseltir)</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Tahmini pH Kayması (1 mL/L)
              <input className="input" value={phShift} onChange={(e) => setPhShift(e.target.value)} />
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Çözünürlük &amp; Rezervuar Uyumu
              <select className="input" value={solubility} onChange={(e) => setSolubility(e.target.value)}>
                <option value="full">Tam Çözünür (RDWC / Damla / Dosatron)</option>
                <option value="medium">Orta (Sirkülasyon Gerekli)</option>
                <option value="sediment">Tortulu (Yalnızca Toprak / El ile Sulama)</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Biyofilm / Kök Bölgesi Riski
              <select className="input" value={biofilmRisk} onChange={(e) => setBiofilmRisk(e.target.value)}>
                <option value="low">Düşük (Temiz Mineral)</option>
                <option value="medium">Orta (Haftalık Hat Kontrolü)</option>
                <option value="high">Yüksek (Organik / Şeker / Mikrobiyal)</option>
              </select>
            </label>
          </div>

          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Depolama Koşulları &amp; Raf Ömrü
            <input className="input" value={storageInfo} onChange={(e) => setStorageInfo(e.target.value)} />
          </label>
        </div>

        {/* Card 3: Dozaj, Karışım Sırası & Güvenlik */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <ShieldAlert size={15} style={{ color: "var(--accent-amber)" }} />
              Dozaj, Karışım Sırası &amp; Kimyasal Uyumluluk
            </h3>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Min. Dozaj ({nutrient.form === "powder" ? "g/L" : "mL/L"})
              <input className="input" value={doseMin} onChange={(e) => setDoseMin(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Maks. Dozaj ({nutrient.form === "powder" ? "g/L" : "mL/L"})
              <input className="input" value={doseMax} onChange={(e) => setDoseMax(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
              Karışım Sırası (Tank)
              <select className="input" value={mixOrder} onChange={(e) => setMixOrder(e.target.value)}>
                <option value="1">1. Silika (İlk)</option>
                <option value="2">2. Cal-Mag</option>
                <option value="3">3. Temel Besin A</option>
                <option value="4">4. Temel Besin B / C</option>
                <option value="5">5. Güçlendirici / PK</option>
                <option value="6">6. Biyostimülan / Enzim</option>
                <option value="7">7. pH Ayarı (Son)</option>
              </select>
            </label>
          </div>

          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            H₂O₂ / Hipokloröz (Steril Sistem) Uyumu
            <select className="input" value={h2o2Compat} onChange={(e) => setH2o2Compat(e.target.value)}>
              <option value="compatible">Uyumlu (Steril RDWC ile Kullanılabilir)</option>
              <option value="caution">Dikkatli (Yüksek Dozda Oksitlenebilir)</option>
              <option value="incompatible">Uyumsuz (Canlı Kültür / Organik — Sterilizatörle Karıştırma)</option>
            </select>
          </label>

          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Çökme &amp; Antagonizm Uyarısı (Ca / SO₄ / PO₄)
            <input
              className="input"
              value={precipWarning}
              onChange={(e) => setPrecipWarning(e.target.value)}
              placeholder="Örn: Konsantre halde Part B veya Cal-Mag ile doğrudan karıştırmayın"
            />
          </label>

          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" }}>
            Laboratuvar &amp; Uygulama Notları
            <textarea
              className="input"
              rows={3}
              style={{ resize: "vertical" }}
              value={labNotes}
              onChange={(e) => setLabNotes(e.target.value)}
              placeholder="Örn: Pompa kalibrasyonu sonrası 15 dk karışım kilidi önerilir..."
            />
          </label>
        </div>

        {/* Card 4: Kullanıldığı Besleme Programları */}
        <div className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div className="card-head">
            <h3>
              <Package size={15} style={{ color: "var(--accent-green)" }} />
              Yer Aldığı Besleme Programları ({usedInPrograms.length})
            </h3>
          </div>
          {usedInPrograms.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
              Bu ürün kayıtlı hazır besleme programlarından birine doğrudan bağlı değil (tekil katkı / evrensel ürün olarak kullanılabilir).
            </p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {usedInPrograms.map((pr) => {
                const isCore = pr.coreProductIds.includes(nutrient.id);
                return (
                  <div key={pr.id} className="list-row">
                    <div>
                      <strong style={{ fontSize: 13.5 }}>{pr.name}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {pr.brand}{pr.line ? ` · ${pr.line}` : ""} · {pr.mediumClass}
                      </div>
                    </div>
                    <span className={`pill ${isCore ? "ok" : "info"}`}>
                      {isCore ? "Temel Set" : "Ek / Takviye"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
