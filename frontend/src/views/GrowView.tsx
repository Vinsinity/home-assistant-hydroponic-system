import { useEffect, useState } from "react";
import { BookOpen, Camera, Leaf, MapPin, Pencil, Plus, Ruler, Trash2 } from "lucide-react";
import type { GrowOsState, PlantInstance } from "../types";
import { ActionModal } from "../components/ActionModal";

interface Props {
  data: GrowOsState;
  activeTab: "journal" | "plants" | "photos";
  onTabChange: (tab: "journal" | "plants" | "photos") => void;
  onEnsureCatalogs?: () => void;
  onAddJournalNote: (note: string, type?: "note" | "measurement", title?: string) => void;
  onAddMeasurement: (ph: number, ec: number, waterTemp: number, note: string) => void;
  onAddPlant: (name: string, cultivar: string, slot: string) => void;
  onUpdatePlant: (plantId: string, label: string, cultivar: string, slot: string, prevSlot: string) => void;
  onArchivePlant: (plantId: string) => void;
  onMovePlant: (plantId: string, newSlot: string) => void;
  onUploadPhoto: (title: string, plantName: string, url: string) => void;
  onStartCycle: (payload: {
    plant_id: string;
    cultivar_id?: string;
    cultivar?: string;
    breeder_id?: string;
    growth_type?: string;
    tracking_mode: "profile" | "journal";
    grow_profile_id: string;
    initial_stage: string;
    start_date: string;
    plant_count: number;
    nutrient_program_id?: string;
    nutrient_program_scope?: "core" | "complete";
  }) => void;
  onAssignProfile: (growProfileId: string, stage: string) => void;
  onSelectStage: (stage: string) => void;
  onFinishCycle: () => void;
}

export function GrowView({
  data,
  activeTab,
  onTabChange,
  onEnsureCatalogs,
  onAddJournalNote,
  onAddMeasurement,
  onAddPlant,
  onUpdatePlant,
  onArchivePlant,
  onMovePlant,
  onUploadPhoto,
  onStartCycle,
  onAssignProfile,
  onSelectStage,
  onFinishCycle,
}: Props) {
  const tab = activeTab;
  const setTab = onTabChange;
  const [filterType, setFilterType] = useState<string>("all");
  const [noteInput, setNoteInput] = useState("");

  const [measureOpen, setMeasureOpen] = useState(false);
  const [phVal, setPhVal] = useState("5.85");
  const [ecVal, setEcVal] = useState("1.92");
  const [wtVal, setWtVal] = useState("19.5");
  const [mNote, setMNote] = useState("");

  const [plantOpen, setPlantOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pBreeder, setPBreeder] = useState("all");
  const [pCultivar, setPCultivar] = useState("");
  const [pSlot, setPSlot] = useState("Kuzey-Batı (KB)");

  const [photoOpen, setPhotoOpen] = useState(false);
  const [phTitle, setPhTitle] = useState("");
  const [phPlant, setPhPlant] = useState(data.plants[0]?.name || "Tüm Alan");
  const [phUrl, setPhUrl] = useState("");

  const [startCycleOpen, setStartCycleOpen] = useState(false);
  const [scBreeder, setScBreeder] = useState("all");
  const [scCultivarId, setScCultivarId] = useState(data.genetics[0]?.id || "");
  const [scMode, setScMode] = useState<"profile" | "journal">("profile");
  const [scProfileId, setScProfileId] = useState(data.profiles[0]?.id || "");

  useEffect(() => {
    if (plantOpen || startCycleOpen) {
      onEnsureCatalogs?.();
    }
  }, [plantOpen, startCycleOpen, onEnsureCatalogs]);

  useEffect(() => {
    if (!scCultivarId && data.genetics.length > 0) {
      setScCultivarId(data.genetics[0].id);
    }
  }, [scCultivarId, data.genetics]);

  useEffect(() => {
    if (!scProfileId && data.profiles.length > 0) {
      setScProfileId(data.profiles[0].id);
    }
  }, [scProfileId, data.profiles]);
  const [scProgramId, setScProgramId] = useState("");
  const [scProgramScope, setScProgramScope] = useState<"core" | "complete">("core");
  const [scStage, setScStage] = useState("germination");
  const [scDate, setScDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scCount, setScCount] = useState("4");

  const [assignProfileOpen, setAssignProfileOpen] = useState(false);
  const [finishCycleOpen, setFinishCycleOpen] = useState(false);
  const [editPlant, setEditPlant] = useState<PlantInstance | null>(null);
  const [epLabel, setEpLabel] = useState("");
  const [epCultivar, setEpCultivar] = useState("");
  const [epSlot, setEpSlot] = useState("");
  const [apProfileId, setApProfileId] = useState(data.activeProfileId || data.profiles[0]?.id || "");
  const [apStage, setApStage] = useState(data.activeStageCode || "veg");

  const SLOT_OPTIONS = [
    { value: "Kuzey-Batı (KB)", label: "Kuzey-Batı (KB)" },
    { value: "Kuzey-Doğu (KD)", label: "Kuzey-Doğu (KD)" },
    { value: "Güney-Batı (GB)", label: "Güney-Batı (GB)" },
    { value: "Güney-Doğu (GD)", label: "Güney-Doğu (GD)" },
    { value: "Merkez", label: "Merkez" },
  ];

  const isAlarmEntry = (j: (typeof data.journal)[number]) =>
    String(j.type) === "alarm" || j.title.toLowerCase() === "alarm";
  const filteredJournal =
    filterType === "all"
      ? data.journal.filter((j) => !isAlarmEntry(j))
      : filterType === "alarm"
        ? data.journal.filter((j) => isAlarmEntry(j))
        : data.journal.filter((j) => j.type === filterType);

  const handleSubmitNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    onAddJournalNote(noteInput.trim(), "note", "Yetiştirici Notu");
    setNoteInput("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPhUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="subtabs">
        <button className={`subtab ${tab === "journal" ? "active" : ""}`} onClick={() => setTab("journal")}>
          <BookOpen size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Günlük Akışı ({data.journal.length})
        </button>
        <button className={`subtab ${tab === "plants" ? "active" : ""}`} onClick={() => setTab("plants")}>
          <Leaf size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Bitkiler &amp; Yerleşim ({data.plants.length})
        </button>
        <button className={`subtab ${tab === "photos" ? "active" : ""}`} onClick={() => setTab("photos")}>
          <Camera size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Fotoğraf Arşivi ({data.photos.length})
        </button>
      </div>

      {tab === "journal" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head" style={{ flexWrap: "wrap" }}>
              <h3>Değişmez Yetiştirme Günlüğü</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button className="btn btn-sm" onClick={() => setMeasureOpen(true)}>
                  <Ruler size={13} /> Ölçüm Ekle
                </button>
                <span className="pill ok">{data.cycleName}</span>
              </div>
            </div>

            <form onSubmit={handleSubmitNote} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <input
                className="input"
                placeholder="Bugün neler değişti? (gözlem, su ekleme, budama...)"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
              <button className="btn btn-primary" type="submit">
                <Plus size={14} /> Kaydet
              </button>
            </form>

            <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
              {[
                ["all", "Yetiştirme"],
                ["note", "Notlar"],
                ["measurement", "Ölçümler"],
                ["dose", "Dozaj"],
                ["photo", "Fotoğraf"],
                ["alarm", `Sistem & Alarmlar (${data.journal.filter(isAlarmEntry).length})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className={`subtab ${filterType === id ? "active" : ""}`}
                  style={{ padding: "3px 9px", fontSize: 11.5 }}
                  onClick={() => setFilterType(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredJournal.map((entry) => (
              <div key={entry.id} className="list-row" style={{ alignItems: "flex-start" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 13.5 }}>{entry.title}</strong>
                    <span className="pill" style={{ fontSize: 10.5, padding: "2px 7px" }}>
                      {entry.author}
                    </span>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
                    {entry.detail}
                  </p>
                </div>
                <span style={{ fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                  {entry.date}
                </span>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="card-head">
              <h3>Aktif Döngü &amp; Profil Yönetimi</h3>
              {data.hasActiveCycle ? (
                <span className="pill ok">Aktif</span>
              ) : (
                <button className="btn btn-sm btn-primary" onClick={() => setStartCycleOpen(true)}>
                  <Plus size={13} /> Döngü Başlat
                </button>
              )}
            </div>
            <div style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <div className="list-row">
                <span style={{ color: "var(--text-secondary)" }}>Alan</span>
                <strong>{data.areaName} ({data.dimensions})</strong>
              </div>
              <div className="list-row">
                <span style={{ color: "var(--text-secondary)" }}>Genetik / Tür</span>
                <strong>{data.cultivar}</strong>
              </div>
              <div className="list-row">
                <span style={{ color: "var(--text-secondary)" }}>Bağlı Profil</span>
                <strong>{data.activeProfileName || "Profil atanmamış"}</strong>
              </div>
              <div className="list-row">
                <span style={{ color: "var(--text-secondary)" }}>Aşama</span>
                {data.activePlanStages && data.activePlanStages.length > 0 ? (
                  <select
                    className="input"
                    style={{ width: "auto", padding: "4px 8px", fontSize: 12 }}
                    value={data.activeStageCode || ""}
                    onChange={(e) => onSelectStage(e.target.value)}
                  >
                    {data.activePlanStages.map((s) => (
                      <option key={s.stage} value={s.stage}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <strong>{data.stageLabel}</strong>
                )}
              </div>
              <div className="list-row">
                <span style={{ color: "var(--text-secondary)" }}>Fotoperiyot</span>
                <strong>{data.photoperiodText}</strong>
              </div>
              <div className="list-row">
                <span style={{ color: "var(--text-secondary)" }}>İlerleme</span>
                <strong className="tabular">Gün {data.dayNumber} / {data.totalDays}</strong>
              </div>
            </div>

            {data.hasActiveCycle && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setApProfileId(data.activeProfileId || data.profiles[0]?.id || "");
                    setApStage(data.activeStageCode || "veg");
                    setAssignProfileOpen(true);
                  }}
                >
                  Profil Ata / Değiştir
                </button>
                <button
                  className="btn btn-sm"
                  style={{ color: "var(--accent-red)" }}
                  onClick={() => setFinishCycleOpen(true)}
                >
                  Döngüyü Bitir
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "plants" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Çadır İçi Bitki Konumları (4 Köşe / 4 Saksı)</h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Köşe sensörleriyle birebir uyumlu 4 saksı yerleşimi — boş köşeye doğrudan bitki ekleyebilir veya mevcut bitkiyi düzenleyip silebilirsiniz.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <span className="pill">{data.method}</span>
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setPSlot("Kuzey-Batı (KB)");
                  setPlantOpen(true);
                }}
              >
                <Plus size={13} /> Bitki Ekle
              </button>
            </div>
          </div>
          {(() => {
            const CORNER_SLOTS = [
              { value: "Kuzey-Batı (KB)", aliases: ["Kuzey-Batı (KB)", "RL", "Kova A (KB)", "nw"] },
              { value: "Kuzey-Doğu (KD)", aliases: ["Kuzey-Doğu (KD)", "RR", "Kova B (KD)", "ne"] },
              { value: "Güney-Batı (GB)", aliases: ["Güney-Batı (GB)", "FL", "Kova C (GB)", "sw"] },
              { value: "Güney-Doğu (GD)", aliases: ["Güney-Doğu (GD)", "FR", "Kova D (GD)", "se"] },
            ];
            const normalizeCorner = (slot: string) => {
              const found = CORNER_SLOTS.find((c) => c.aliases.includes(slot));
              return found ? found.value : slot;
            };
            const placedIds = new Set<string>();
            const cornerCards = CORNER_SLOTS.map((c) => {
              const match = data.plants.find((p) => !placedIds.has(p.id) && normalizeCorner(p.slot) === c.value);
              if (match) placedIds.add(match.id);
              return { corner: c.value, plant: match };
            });
            const extraPlants = data.plants.filter((p) => !placedIds.has(p.id));
            return (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                  {cornerCards.map(({ corner, plant: p }) =>
                    p ? (
                      <div key={corner} className="corner-box active">
                        <div className="corner-head">
                          <span>{corner}</span>
                          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                            <span className="pill ok" style={{ fontSize: 10, padding: "2px 6px" }}>{p.name}</span>
                            <button
                              className="btn btn-sm"
                              style={{ padding: "3px 6px" }}
                              title="Bitkiyi Düzenle"
                              onClick={() => {
                                setEditPlant(p);
                                setEpLabel(p.name);
                                setEpCultivar(p.cultivar);
                                setEpSlot(normalizeCorner(p.slot));
                              }}
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              className="btn btn-sm"
                              style={{ padding: "3px 6px", color: "var(--accent-red)" }}
                              title="Bitkiyi Sil"
                              onClick={() => onArchivePlant(p.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                        <strong style={{ fontSize: 14 }}>{p.cultivar}</strong>
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{p.stage}</span>
                        <select
                          className="input"
                          style={{ padding: "5px 8px", fontSize: 11.5, marginTop: 4 }}
                          value={normalizeCorner(p.slot)}
                          onChange={(e) => onMovePlant(p.id, e.target.value)}
                        >
                          {SLOT_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div key={corner} className="corner-box" style={{ justifyContent: "space-between", minHeight: 120 }}>
                        <div className="corner-head">
                          <span>{corner}</span>
                          <span className="pill" style={{ fontSize: 10 }}>Boş Saksı</span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          Bu köşede henüz bitki yok.
                        </div>
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            setPSlot(corner);
                            setPlantOpen(true);
                          }}
                        >
                          <Plus size={12} /> Bu Köşeye Bitki Ekle
                        </button>
                      </div>
                    )
                  )}
                </div>
                {extraPlants.length > 0 && (
                  <div className="grid-metrics" style={{ marginTop: 12 }}>
                    {extraPlants.map((p) => (
                      <div key={p.id} className="corner-box active">
                        <div className="corner-head">
                          <span>{p.name}</span>
                          <div style={{ display: "flex", gap: 4 }}>
                            <button
                              className="btn btn-sm"
                              style={{ padding: "3px 6px" }}
                              onClick={() => {
                                setEditPlant(p);
                                setEpLabel(p.name);
                                setEpCultivar(p.cultivar);
                                setEpSlot(p.slot);
                              }}
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              className="btn btn-sm"
                              style={{ padding: "3px 6px", color: "var(--accent-red)" }}
                              onClick={() => onArchivePlant(p.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                        <strong style={{ fontSize: 14 }}>{p.cultivar}</strong>
                        <span style={{ fontSize: 12, color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 4 }}>
                          <MapPin size={12} /> {p.slot}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {tab === "photos" && (
        <div className="card">
          <div className="card-head">
            <h3>Zaman Damgalı Fotoğraf Arşivi</h3>
            <button className="btn btn-sm btn-primary" onClick={() => setPhotoOpen(true)}>
              <Camera size={13} /> Fotoğraf Yükle
            </button>
          </div>
          <div className="grid-equal-2">
            {data.photos.map((ph) => (
              <div key={ph.id} className="corner-box active" style={{ padding: 0, overflow: "hidden" }}>
                <img
                  src={ph.url}
                  alt={ph.title}
                  style={{ width: "100%", height: 190, objectFit: "cover", display: "block" }}
                />
                <div style={{ padding: "12px 14px", display: "grid", gap: 4 }}>
                  <strong style={{ fontSize: 13.5 }}>{ph.title}</strong>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)" }}>
                    <span>{ph.plantName} · {ph.stage}</span>
                    <span>{ph.date}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ActionModal
        open={measureOpen}
        title="Manuel Ölçüm Kaydet"
        subtitle="Girilen değerler değişmez günlüğe işlenir."
        onClose={() => setMeasureOpen(false)}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            pH
            <input className="input" value={phVal} onChange={(e) => setPhVal(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            EC (mS/cm)
            <input className="input" value={ecVal} onChange={(e) => setEcVal(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Su Sıcaklığı (°C)
            <input className="input" value={wtVal} onChange={(e) => setWtVal(e.target.value)} />
          </label>
        </div>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Not (Opsiyonel)
          <input className="input" placeholder="Örn: Kalibre el probu ile doğrulandı" value={mNote} onChange={(e) => setMNote(e.target.value)} />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setMeasureOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onAddMeasurement(Number(phVal) || 5.8, Number(ecVal) || 1.9, Number(wtVal) || 19.5, mNote);
              setMeasureOpen(false);
              setMNote("");
            }}
          >
            Ölçümü Kaydet
          </button>
        </div>
      </ActionModal>

      <ActionModal open={plantOpen} title="Yeni Bitki Kaydet" onClose={() => setPlantOpen(false)}>
        {(() => {
          const pBreeders = Array.from(new Set(data.genetics.map((g) => g.breeder))).sort((a, b) =>
            a.localeCompare(b, "tr")
          );
          const pGenetics =
            pBreeder === "all" ? data.genetics : data.genetics.filter((g) => g.breeder === pBreeder);
          const selectedValue = pCultivar || pGenetics[0]?.name || "";
          return (
            <>
              <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                Bitki Kodu / Etiketi
                <input className="input" placeholder="Örn: KB-01" value={pName} onChange={(e) => setPName(e.target.value)} />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                  Breeder / Tohum Bankası
                  <select
                    className="input"
                    value={pBreeder}
                    onChange={(e) => {
                      const nextB = e.target.value;
                      setPBreeder(nextB);
                      const first = (nextB === "all"
                        ? data.genetics
                        : data.genetics.filter((g) => g.breeder === nextB))[0];
                      if (first) setPCultivar(first.name);
                    }}
                  >
                    <option value="all">Tüm Breeder'lar ({pBreeders.length})</option>
                    {pBreeders.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                  Genetik / Çeşit
                  <select
                    className="input"
                    value={selectedValue}
                    onChange={(e) => setPCultivar(e.target.value)}
                  >
                    {pGenetics.map((g) => (
                      <option key={g.id} value={g.name}>
                        {g.name} ({g.type})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                Konum / Köşe
                <select className="input" value={pSlot} onChange={(e) => setPSlot(e.target.value)}>
                  {SLOT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn" onClick={() => setPlantOpen(false)}>İptal</button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    if (!pName.trim()) return;
                    onAddPlant(pName.trim(), selectedValue, pSlot);
                    setPName("");
                    setPlantOpen(false);
                  }}
                >
                  Bitkiyi Ekle
                </button>
              </div>
            </>
          );
        })()}
      </ActionModal>

      <ActionModal open={photoOpen} title="Fotoğraf Yükle" subtitle="Seçilen görsel yerel arşive ve günlüğe eklenir." onClose={() => setPhotoOpen(false)}>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Başlık
          <input className="input" placeholder="Örn: 43. Gün Kanopi Görünümü" value={phTitle} onChange={(e) => setPhTitle(e.target.value)} />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          İlgili Bitki / Alan
          <select className="input" value={phPlant} onChange={(e) => setPhPlant(e.target.value)}>
            <option>Tüm Alan</option>
            {data.plants.map((p) => (
              <option key={p.id}>{p.name} · {p.slot}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Görsel Seç (PNG / JPG)
          <input className="input" type="file" accept="image/*" onChange={handleFileChange} />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setPhotoOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onUploadPhoto(phTitle.trim() || "Kanopi Kaydı", phPlant, phUrl);
              setPhTitle("");
              setPhUrl("");
              setPhotoOpen(false);
            }}
          >
            Arşive Kaydet
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={startCycleOpen}
        title="Yeni Yetiştirme Döngüsü Başlat"
        subtitle="Genetik, Yetiştirme Profili ve Besleme Programı döngü başlangıcında birleşir ve snapshot olarak kaydedilir."
        onClose={() => setStartCycleOpen(false)}
      >
        {(() => {
          const cycleBreeders = Array.from(new Set(data.genetics.map((g) => g.breeder))).sort((a, b) =>
            a.localeCompare(b, "tr")
          );
          const visibleGenetics =
            scBreeder === "all" ? data.genetics : data.genetics.filter((g) => g.breeder === scBreeder);
          const selectedGen = data.genetics.find((g) => g.id === scCultivarId);
          return (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                  Breeder / Tohum Bankası
                  <select
                    className="input"
                    value={scBreeder}
                    onChange={(e) => {
                      const nextB = e.target.value;
                      setScBreeder(nextB);
                      const first = (nextB === "all"
                        ? data.genetics
                        : data.genetics.filter((g) => g.breeder === nextB))[0];
                      if (first) {
                        setScCultivarId(first.id);
                        if (first.recommendedProfileId && data.profiles.some((p) => p.id === first.recommendedProfileId)) {
                          setScProfileId(first.recommendedProfileId);
                        }
                      }
                    }}
                  >
                    <option value="all">Tüm Breeder'lar ({cycleBreeders.length})</option>
                    {cycleBreeders.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                  Cannabis Genetiği (Cultivar)
                  <select
                    className="input"
                    value={scCultivarId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setScCultivarId(cid);
                      const g = data.genetics.find((item) => item.id === cid);
                      if (g?.recommendedProfileId && data.profiles.some((p) => p.id === g.recommendedProfileId)) {
                        setScProfileId(g.recommendedProfileId);
                      }
                    }}
                  >
                    {visibleGenetics.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.type})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {selectedGen && (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "6px 10px", borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
                  {selectedGen.type} · Veg {selectedGen.vegDays ?? "—"}g · Çiçeklenme {selectedGen.floweringDays ?? "—"}g · EC Hassasiyeti:{" "}
                  {selectedGen.ecSensitivity === "low" ? "Düşük (Hassas)" : selectedGen.ecSensitivity === "high" ? "Yüksek" : "Orta"}
                </div>
              )}
              <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                Takip Biçimi
                <select
                  className="input"
                  value={scMode}
                  onChange={(e) => setScMode(e.target.value as "profile" | "journal")}
                >
                  <option value="profile">Profil Takipli (Önerilen — Hedef Bantlı)</option>
                  <option value="journal">Yalnızca Günlük Modu</option>
                </select>
              </label>
              {scMode === "profile" && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                      Yetiştirme Profili (Hedefler)
                      <select className="input" value={scProfileId} onChange={(e) => setScProfileId(e.target.value)}>
                        {data.profiles.map((pr) => (
                          <option key={pr.id} value={pr.id}>{pr.name}</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                      Başlangıç Aşaması
                      <select className="input" value={scStage} onChange={(e) => setScStage(e.target.value)}>
                        <option value="germination">Çimlenme</option>
                        <option value="early_veg">Erken Gelişim</option>
                        <option value="veg">Vejetatif (Veg)</option>
                        <option value="bloom">Çiçeklenme (Bloom)</option>
                      </select>
                    </label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
                    <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                      Besleme Programı (Opsiyonel)
                      <select className="input" value={scProgramId} onChange={(e) => setScProgramId(e.target.value)}>
                        <option value="">Program Seçilmedi (Manuel / Mevcut Envanter)</option>
                        {data.nutrientPrograms.map((pr) => (
                          <option key={pr.id} value={pr.id}>
                            {pr.brand} · {pr.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                      Program Kapsamı
                      <select
                        className="input"
                        value={scProgramScope}
                        onChange={(e) => setScProgramScope(e.target.value as "core" | "complete")}
                        disabled={!scProgramId}
                      >
                        <option value="core">Temel Set</option>
                        <option value="complete">Tam Set (Ekler Dahil)</option>
                      </select>
                    </label>
                  </div>
                </>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                  Başlangıç Tarihi
                  <input className="input" type="date" value={scDate} onChange={(e) => setScDate(e.target.value)} />
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                  Bitki Sayısı
                  <input className="input" type="number" min={1} value={scCount} onChange={(e) => setScCount(e.target.value)} />
                </label>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn" onClick={() => setStartCycleOpen(false)}>İptal</button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    onStartCycle({
                      plant_id: "cannabis",
                      cultivar_id: selectedGen?.id || undefined,
                      cultivar: selectedGen?.name || undefined,
                      breeder_id: selectedGen?.breederId || undefined,
                      growth_type: selectedGen ? (selectedGen.type === "Autoflower" ? "autoflower" : "photoperiod") : "photoperiod",
                      tracking_mode: scMode,
                      grow_profile_id: scProfileId || data.profiles[0]?.id || "",
                      initial_stage: scStage,
                      start_date: scDate,
                      plant_count: Number(scCount) || 1,
                      nutrient_program_id: scProgramId || undefined,
                      nutrient_program_scope: scProgramId ? scProgramScope : undefined,
                    });
                    setStartCycleOpen(false);
                  }}
                >
                  Döngüyü Başlat
                </button>
              </div>
            </>
          );
        })()}
      </ActionModal>

      <ActionModal
        open={assignProfileOpen}
        title="Aktif Döngüye Profil Ata"
        subtitle="Seçilen profilin aşama hedefleri (VPD, Sıcaklık, Nem, pH, EC) aktif döngüye uygulanır."
        onClose={() => setAssignProfileOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Yetiştirme Profili
          <select className="input" value={apProfileId} onChange={(e) => setApProfileId(e.target.value)}>
            {data.profiles.length === 0 ? (
              <option value="">Kayıtlı profil yok — Kütüphane'den oluşturun</option>
            ) : (
              data.profiles.map((pr) => (
                <option key={pr.id} value={pr.id}>{pr.name}</option>
              ))
            )}
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Aktif Aşama
          <select className="input" value={apStage} onChange={(e) => setApStage(e.target.value)}>
            <option value="germination">Çimlenme</option>
            <option value="early_veg">Erken Gelişim</option>
            <option value="veg">Vejetatif (Veg)</option>
            <option value="bloom">Çiçeklenme (Bloom)</option>
            <option value="darkness">Karanlık</option>
            <option value="harvest">Hasat</option>
          </select>
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setAssignProfileOpen(false)}>İptal</button>
          <button
            className="btn btn-primary"
            disabled={!apProfileId}
            onClick={() => {
              onAssignProfile(apProfileId, apStage);
              setAssignProfileOpen(false);
            }}
          >
            Profili Döngüye Bağla
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={finishCycleOpen}
        title="Yetiştirme Döngüsünü Bitir"
        subtitle="Aktif döngü ve bağlı bitkiler tamamlandı olarak arşivlenir; tüm günlük kayıtları korunur."
        onClose={() => setFinishCycleOpen(false)}
      >
        <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
          <strong>{data.cycleName}</strong> döngüsünü sonlandırmak istediğinizden emin misiniz? Sonrasında yeni bir döngü başlatabilirsiniz.
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setFinishCycleOpen(false)}>Vazgeç</button>
          <button
            className="btn btn-primary"
            style={{ background: "var(--accent-red)", borderColor: "var(--accent-red)" }}
            onClick={() => {
              onFinishCycle();
              setFinishCycleOpen(false);
            }}
          >
            Evet, Döngüyü Bitir
          </button>
        </div>
      </ActionModal>

      <ActionModal
        open={Boolean(editPlant)}
        title={editPlant ? `${editPlant.name} · Bitkiyi Düzenle` : "Bitkiyi Düzenle"}
        subtitle="Bitki etiketini, genetiğini veya çadır içi konumunu güncelleyin."
        onClose={() => setEditPlant(null)}
      >
        {editPlant && (
          <>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Bitki Etiketi / Adı
              <input className="input" value={epLabel} onChange={(e) => setEpLabel(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Genetik / Çeşit
              <select
                className="input"
                value={data.genetics.some((g) => g.name === epCultivar) ? epCultivar : "__custom__"}
                onChange={(e) => {
                  if (e.target.value !== "__custom__") {
                    setEpCultivar(e.target.value);
                  }
                }}
              >
                {!data.genetics.some((g) => g.name === epCultivar) && (
                  <option value="__custom__">{epCultivar || "Özel Genetik"}</option>
                )}
                {data.genetics.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.breeder} · {g.name} ({g.type})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Konum / Köşe
              <select className="input" value={epSlot} onChange={(e) => setEpSlot(e.target.value)}>
                {!SLOT_OPTIONS.some((o) => o.value === epSlot) && epSlot && (
                  <option value={epSlot}>{epSlot}</option>
                )}
                {SLOT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="btn" onClick={() => setEditPlant(null)}>İptal</button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  if (!epLabel.trim()) return;
                  onUpdatePlant(editPlant.id, epLabel.trim(), epCultivar.trim(), epSlot, editPlant.slot);
                  setEditPlant(null);
                }}
              >
                Kaydet
              </button>
            </div>
          </>
        )}
      </ActionModal>
    </div>
  );
}
