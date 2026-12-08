import { useEffect, useState } from "react";
import { Bell, Download, Plus, Send, Settings, Trash2 } from "lucide-react";
import type { GrowOsState } from "../types";
import { ActionModal } from "../components/ActionModal";
import { apiGet, apiPost } from "../api/client";

export interface AreaUpdatePayload {
  name: string;
  location?: string;
  dimensions: {
    width_cm: number;
    depth_cm: number;
    height_cm: number;
  };
  growing: {
    growing_method: string;
    growing_medium: string;
    working_volume_l: number;
  };
}

interface NotificationChannel {
  id: string;
  type: "telegram" | "ntfy" | "webhook";
  name: string;
  enabled: boolean;
  min_severity?: "warning" | "critical";
  chat_id?: string;
  topic?: string;
  bot_token_configured?: boolean;
  url_configured?: boolean;
}

interface Props {
  data: GrowOsState;
  token: string;
  onOpenOnboarding: () => void;
  onUpdateArea: (payload: AreaUpdatePayload) => Promise<void> | void;
  onExportBackup: () => void;
  onShowToast?: (msg: string) => void;
}

export function AreaSettingsView({
  data,
  token,
  onOpenOnboarding,
  onUpdateArea,
  onExportBackup,
  onShowToast,
}: Props) {
  const [activeTab, setActiveTab] = useState<"area" | "notifications" | "system">("area");
  const cfg = data.areaConfig;
  const [areaEditOpen, setAreaEditOpen] = useState(false);
  const [aName, setAName] = useState(data.areaName);
  const [aLocation, setALocation] = useState(cfg?.location || "");
  const [wCm, setWCm] = useState(String(cfg?.widthCm ?? 150));
  const [dCm, setDCm] = useState(String(cfg?.depthCm ?? 150));
  const [hCm, setHCm] = useState(String(cfg?.heightCm ?? 200));
  const [gMethod, setGMethod] = useState(cfg?.growingMethod || "RDWC");
  const [gMedium, setGMedium] = useState(cfg?.growingMedium || "Expanded clay");
  const [volL, setVolL] = useState(String(cfg?.workingVolumeL ?? 125));

  const [channels, setChannels] = useState<NotificationChannel[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [nType, setNType] = useState<"telegram" | "ntfy" | "webhook">("telegram");
  const [nName, setNName] = useState("Telegram Alarm Botu");
  const [nSeverity, setNSeverity] = useState<"warning" | "critical">("warning");
  const [nBotToken, setNBotToken] = useState("");
  const [nChatId, setNChatId] = useState("");
  const [nUrl, setNUrl] = useState("");
  const [nTopic, setNTopic] = useState("");
  const [nAuthHeader, setNAuthHeader] = useState("");
  const [busyNotif, setBusyNotif] = useState(false);

  const loadNotifications = async () => {
    if (!token) return;
    try {
      const res = await apiGet<{ notifications: NotificationChannel[] }>("/api/v1/notifications", token);
      if (Array.isArray(res?.notifications)) {
        setChannels(res.notifications);
      }
    } catch {
      // viewer role or transient error
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, [token]);

  const openAreaEditor = () => {
    setAName(data.areaName);
    setALocation(cfg?.location || "");
    setWCm(String(cfg?.widthCm ?? 150));
    setDCm(String(cfg?.depthCm ?? 150));
    setHCm(String(cfg?.heightCm ?? 200));
    setGMethod(cfg?.growingMethod || "RDWC");
    setGMedium(cfg?.growingMedium || "Expanded clay");
    setVolL(String(cfg?.workingVolumeL ?? 125));
    setAreaEditOpen(true);
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="subtabs" role="group" aria-label="Alan ayarları bölümleri">
        <button className={`subtab ${activeTab === "area" ? "active" : ""}`} onClick={() => setActiveTab("area")} aria-pressed={activeTab === "area"}>Alan ve Tank</button>
        <button className={`subtab ${activeTab === "notifications" ? "active" : ""}`} onClick={() => setActiveTab("notifications")} aria-pressed={activeTab === "notifications"}>Bildirimler ({channels.length})</button>
        <button className={`subtab ${activeTab === "system" ? "active" : ""}`} onClick={() => setActiveTab("system")} aria-pressed={activeTab === "system"}>Yedekleme ve Kurulum</button>
      </div>

      {activeTab === "area" && <>
      {/* 1. Alan, Ölçüler & RDWC Su Hacmi */}
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <h3>
            <Settings size={16} style={{ color: "var(--accent-green)" }} />
            Yetiştirme Alanı ve Tank
          </h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-sm btn-primary" onClick={openAreaEditor}>
              Alan &amp; Tank Hacmini Düzenle
            </button>
          </div>
        </div>

        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Yetiştirme Alanı &amp; Ölçüler</span>
          <strong>
            {data.areaName} ({data.dimensions})
            {cfg?.location ? ` · ${cfg.location}` : ""}
          </strong>
        </div>
        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Sistem Yöntemi &amp; Ortam</span>
          <strong>
            {cfg?.growingMethod || "RDWC"} · {cfg?.growingMedium || "Expanded clay"}
          </strong>
        </div>
        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Aktif Sistem / Tank Çalışma Hacmi (Otonom Dozaj Referansı)</span>
          <strong className="tabular" style={{ color: "var(--accent-cyan)" }}>
            {cfg?.workingVolumeL ?? 0} L
          </strong>
        </div>
        <div className="list-row">
          <span style={{ color: "var(--text-secondary)" }}>Ortam Sensörü Politikası</span>
          <strong>Min. 1 Harici · Önerilen 4 Köşe (Sıcaklık + Nem + CO₂)</strong>
        </div>
      </div>
      </>}

      {activeTab === "notifications" && <>
      {/* 2. Uzaktan Alarm Bildirim Kanalları (Telegram / ntfy / Webhook) */}
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h3>
              <Bell size={16} style={{ color: "var(--accent-amber)" }} />
              Uzaktan Alarm Bildirim Kanalları ({channels.length})
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
              Kritik pH/EC sapması, sensör/cihaz kopması veya E-STOP durumunda telefonunuza anında bildirim gönderir.
            </p>
          </div>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setNType("telegram");
              setNName("Telegram Alarm Botu");
              setNSeverity("warning");
              setNBotToken("");
              setNChatId("");
              setNUrl("");
              setNTopic("");
              setNAuthHeader("");
              setNotifOpen(true);
            }}
          >
            <Plus size={13} /> Bildirim Kanalı Ekle
          </button>
        </div>

        {channels.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: 0 }}>
            Henüz bildirim kanalı tanımlanmamış. Otonom RDWC güvenliği için en az 1 Telegram veya ntfy kanalı eklemeniz önerilir.
          </p>
        ) : (
          channels.map((ch) => (
            <div key={ch.id} className="list-row">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>{ch.name}</strong>
                  <span className="pill info" style={{ fontSize: 10.5 }}>
                    {ch.type.toUpperCase()}
                  </span>
                  <span className="pill" style={{ fontSize: 10.5 }}>
                    Min: {ch.min_severity === "critical" ? "Sadece Kritik" : "Uyarı & Kritik"}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                  {ch.type === "telegram"
                    ? `Chat ID: ${ch.chat_id || "—"} · Token: ${ch.bot_token_configured ? "Kayıtlı" : "Eksik"}`
                    : `Hedef URL: ${ch.url_configured ? "Kayıtlı" : ch.topic || "—"}`}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <button
                  className="btn btn-sm"
                  disabled={busyNotif}
                  onClick={async () => {
                    setBusyNotif(true);
                    try {
                      await apiPost("/api/v1/notifications/test", { id: ch.id }, token);
                      onShowToast?.(`"${ch.name}" kanalına test bildirimi gönderildi.`);
                    } catch (err: any) {
                      onShowToast?.(err?.message || "Test bildirimi gönderilemedi.");
                    } finally {
                      setBusyNotif(false);
                    }
                  }}
                >
                  <Send size={12} /> Test Gönder
                </button>
                <button
                  className="btn btn-sm"
                  style={{ color: "var(--accent-red)" }}
                  disabled={busyNotif}
                  onClick={async () => {
                    setBusyNotif(true);
                    try {
                      await apiPost("/api/v1/notifications/remove", { id: ch.id }, token);
                      await loadNotifications();
                      onShowToast?.("Bildirim kanalı silindi.");
                    } catch (err: any) {
                      onShowToast?.(err?.message || "Kanal silinemedi.");
                    } finally {
                      setBusyNotif(false);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      </>}

      {activeTab === "system" && (
        <div className="card">
          <div className="card-head">
            <h3><Settings size={16} /> Sistem Araçları</h3>
          </div>
          <p style={{ margin: "0 0 14px", color: "var(--text-secondary)", fontSize: 12.5 }}>
            Kurulum sihirbazını yeniden açın veya GrowAsist yapılandırmasının JSON yedeğini indirin.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={onOpenOnboarding}>Kurulum Sihirbazı</button>
            <button className="btn" onClick={onExportBackup}><Download size={12} /> JSON Yedek İndir</button>
          </div>
        </div>
      )}

      {/* Modal 1: Alan & Çalışma Hacmi Düzenle */}
      <ActionModal
        open={areaEditOpen}
        title="Yetiştirme Alanı & Tank Hacmini Düzenle"
        subtitle="Çadır boyutları ve aktif RDWC sistemindeki toplam su hacmi (L) dozaj hesaplarında doğrudan kullanılır."
        onClose={() => setAreaEditOpen(false)}
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Alan Adı
            <input className="input" value={aName} onChange={(e) => setAName(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Konum (Opsiyonel)
            <input className="input" value={aLocation} onChange={(e) => setALocation(e.target.value)} placeholder="Örn: Bodrum / Oda 1" />
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Genişlik (cm)
            <input className="input" type="number" min={20} max={5000} value={wCm} onChange={(e) => setWCm(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Derinlik (cm)
            <input className="input" type="number" min={20} max={5000} value={dCm} onChange={(e) => setDCm(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Yükseklik (cm)
            <input className="input" type="number" min={20} max={5000} value={hCm} onChange={(e) => setHCm(e.target.value)} />
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Yetiştirme Yöntemi
            <select className="input" value={gMethod} onChange={(e) => setGMethod(e.target.value)}>
              <option value="RDWC">RDWC</option>
              <option value="DWC">DWC</option>
              <option value="Coco">Coco</option>
              <option value="Soil">Toprak</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Yetiştirme Ortamı
            <input className="input" value={gMedium} onChange={(e) => setGMedium(e.target.value)} placeholder="Expanded clay" />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Çalışma Su Hacmi (Litre)
            <input
              className="input"
              type="number"
              min={1}
              max={100000}
              step="1"
              value={volL}
              onChange={(e) => setVolL(e.target.value)}
            />
          </label>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setAreaEditOpen(false)}>
            İptal
          </button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              await onUpdateArea({
                name: aName.trim() || data.areaName,
                location: aLocation.trim(),
                dimensions: {
                  width_cm: Math.max(20, Number(wCm) || 150),
                  depth_cm: Math.max(20, Number(dCm) || 150),
                  height_cm: Math.max(20, Number(hCm) || 200),
                },
                growing: {
                  growing_method: gMethod.trim() || "RDWC",
                  growing_medium: gMedium.trim() || "Expanded clay",
                  working_volume_l: Math.max(0, Number(volL) || 0),
                },
              });
              setAreaEditOpen(false);
            }}
          >
            Kaydet
          </button>
        </div>
      </ActionModal>

      {/* Modal 2: Yeni Bildirim Kanalı Ekle */}
      <ActionModal
        open={notifOpen}
        title="Alarm Bildirim Kanalı Ekle"
        subtitle="Token ve URL bilgileri veritabanında gizli tutulur; dışa aktarılan günlüklerde asla yer almaz."
        onClose={() => setNotifOpen(false)}
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Kanal Türü
            <select
              className="input"
              value={nType}
              onChange={(e) => {
                const v = e.target.value as "telegram" | "ntfy" | "webhook";
                setNType(v);
                setNName(v === "telegram" ? "Telegram Alarm Botu" : v === "ntfy" ? "ntfy Bildirim" : "Özel Webhook");
              }}
            >
              <option value="telegram">Telegram Bot</option>
              <option value="ntfy">ntfy.sh</option>
              <option value="webhook">HTTP Webhook (JSON)</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            Minimum Önem Seviyesi
            <select className="input" value={nSeverity} onChange={(e) => setNSeverity(e.target.value as "warning" | "critical")}>
              <option value="warning">Uyarı &amp; Kritik Alarmlar</option>
              <option value="critical">Sadece Kritik Alarmlar</option>
            </select>
          </label>
        </div>

        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Kanal Adı
          <input className="input" value={nName} onChange={(e) => setNName(e.target.value)} />
        </label>

        {nType === "telegram" ? (
          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Bot Token (@BotFather)
              <input
                className="input"
                type="password"
                value={nBotToken}
                onChange={(e) => setNBotToken(e.target.value)}
                placeholder="123456789:AAH..."
              />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Chat ID
              <input
                className="input"
                value={nChatId}
                onChange={(e) => setNChatId(e.target.value)}
                placeholder="-100... veya kullanıcı ID"
              />
            </label>
          </div>
        ) : (
          <>
            {nType === "ntfy" && (
              <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
                ntfy Konu Adı (veya aşağıya tam URL girin)
                <input
                  className="input"
                  value={nTopic}
                  onChange={(e) => setNTopic(e.target.value)}
                  placeholder="growasist-alarm-ozel"
                />
              </label>
            )}
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Hedef HTTP(S) URL
              <input
                className="input"
                value={nUrl}
                onChange={(e) => setNUrl(e.target.value)}
                placeholder={nType === "ntfy" ? "https://ntfy.sh/growasist-alarm" : "https://ornek.com/webhook"}
              />
            </label>
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
              Authorization Başlığı (Opsiyonel)
              <input
                className="input"
                type="password"
                value={nAuthHeader}
                onChange={(e) => setNAuthHeader(e.target.value)}
                placeholder="Bearer ..."
              />
            </label>
          </>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setNotifOpen(false)}>
            İptal
          </button>
          <button
            className="btn btn-primary"
            disabled={busyNotif}
            onClick={async () => {
              setBusyNotif(true);
              try {
                await apiPost(
                  "/api/v1/notifications/save",
                  {
                    type: nType,
                    name: nName.trim() || nType,
                    enabled: true,
                    min_severity: nSeverity,
                    ...(nType === "telegram"
                      ? { bot_token: nBotToken.trim(), chat_id: nChatId.trim() }
                      : { url: nUrl.trim(), topic: nTopic.trim(), auth_header: nAuthHeader.trim() }),
                  },
                  token
                );
                await loadNotifications();
                setNotifOpen(false);
                onShowToast?.("Bildirim kanalı kaydedildi.");
              } catch (err: any) {
                onShowToast?.(err?.message || "Bildirim kanalı kaydedilemedi.");
              } finally {
                setBusyNotif(false);
              }
            }}
          >
            Kanalı Kaydet
          </button>
        </div>
      </ActionModal>
    </div>
  );
}
