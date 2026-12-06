import { useEffect, useState } from "react";
import { Pencil, Shield, Trash2, UserPlus } from "lucide-react";
import { ActionModal } from "../components/ActionModal";

interface Props {
  token: string;
  currentUser: { id: string; username: string; display_name: string; role: "admin" | "operator" | "viewer" } | null;
}

export function UsersView({ token, currentUser }: Props) {
  const [users, setUsers] = useState<Array<{ id: string; username: string; display_name: string; role: string; active: boolean }>>([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [uId, setUId] = useState("");
  const [uUsername, setUUsername] = useState("");
  const [uDisplayName, setUDisplayName] = useState("");
  const [uRole, setURole] = useState<"admin" | "operator" | "viewer">("viewer");
  const [uPassword, setUPassword] = useState("");
  const [uActive, setUActive] = useState(true);
  const [userError, setUserError] = useState("");

  useEffect(() => {
    if (!token || currentUser?.role !== "admin") return;
    fetch("/api/v1/users", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.users)) setUsers(d.users);
      })
      .catch(() => {});
  }, [token, currentUser?.role]);

  async function saveUserForm() {
    setUserError("");
    try {
      const res = await fetch("/api/v1/users/save", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          id: uId || undefined,
          username: uUsername.trim(),
          display_name: uDisplayName.trim() || uUsername.trim(),
          role: uRole,
          password: uPassword,
          active: uActive,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || "Kullanıcı kaydedilemedi");
      if (Array.isArray(payload?.result?.users)) setUsers(payload.result.users);
      setUserModalOpen(false);
    } catch (err: any) {
      setUserError(err?.message || "Kullanıcı kaydedilemedi");
    }
  }

  async function removeUser(id: string) {
    try {
      const res = await fetch("/api/v1/users/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || "Kullanıcı silinemedi");
      if (Array.isArray(payload?.result?.users)) setUsers(payload.result.users);
    } catch (err: any) {
      setUserError(err?.message || "Kullanıcı silinemedi");
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
          <h3>
            <Shield size={16} style={{ color: "var(--accent-green)" }} />
            Kullanıcılar &amp; Yetkiler (RBAC)
          </h3>
          {currentUser?.role === "admin" && (
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                setUId("");
                setUUsername("");
                setUDisplayName("");
                setURole("viewer");
                setUPassword("");
                setUActive(true);
                setUserError("");
                setUserModalOpen(true);
              }}
            >
              <UserPlus size={12} /> Kullanıcı Ekle
            </button>
          )}
        </div>
        {currentUser?.role !== "admin" ? (
          <div className="muted" style={{ fontSize: 12.5 }}>
            Kullanıcı ve rol yönetimi yalnızca <strong>Admin</strong> yetkisine sahip hesaplar tarafından yapılabilir.
          </div>
        ) : users.length === 0 ? (
          <div className="muted" style={{ fontSize: 12.5 }}>Kullanıcı listesi yükleniyor...</div>
        ) : (
          <div className="list-rows">
            {users.map((u) => (
              <div key={u.id} className="list-row">
                <div>
                  <strong style={{ fontSize: 13 }}>{u.display_name}</strong>{" "}
                  <span className="muted" style={{ fontSize: 11.5 }}>@{u.username}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`pill ${u.role === "admin" ? "ok" : u.role === "operator" ? "info" : "warn"}`}>
                    {u.role === "admin" ? "Admin (Tam Yetki)" : u.role === "operator" ? "Operatör" : "İzleyici (Salt Okunur)"}
                  </span>
                  {!u.active && <span className="pill danger">Pasif</span>}
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      setUId(u.id);
                      setUUsername(u.username);
                      setUDisplayName(u.display_name);
                      setURole((u.role as "admin" | "operator" | "viewer") || "viewer");
                      setUPassword("");
                      setUActive(u.active);
                      setUserError("");
                      setUserModalOpen(true);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button className="btn btn-sm btn-danger" onClick={() => void removeUser(u.id)}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ActionModal
        open={userModalOpen}
        title={uId ? "Kullanıcıyı Düzenle" : "Yeni Kullanıcı Oluştur"}
        subtitle="Admin: tüm ayarlar · Operatör: günlük, bitki, cihaz & kamera · İzleyici: salt okunur"
        onClose={() => setUserModalOpen(false)}
      >
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Kullanıcı Adı
          <input className="input" value={uUsername} onChange={(e) => setUUsername(e.target.value)} placeholder="ornek: bahcevan" />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Görünen Ad
          <input className="input" value={uDisplayName} onChange={(e) => setUDisplayName(e.target.value)} placeholder="Örn: Ahmet Yılmaz" />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          Rol (RBAC)
          <select className="input" value={uRole} onChange={(e) => setURole(e.target.value as "admin" | "operator" | "viewer")}>
            <option value="viewer">İzleyici (Sadece İzleme)</option>
            <option value="operator">Operatör (Günlük, Bitki, Cihaz &amp; Kamera)</option>
            <option value="admin">Admin (Tam Sistem &amp; Otomasyon Yetkisi)</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
          {uId ? "Yeni Şifre (boş bırakılırsa değişmez)" : "Şifre"}
          <input className="input" type="password" value={uPassword} onChange={(e) => setUPassword(e.target.value)} placeholder="En az 4 karakter" />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
          <input type="checkbox" checked={uActive} onChange={(e) => setUActive(e.target.checked)} />
          Hesap Aktif
        </label>
        {userError && <div style={{ fontSize: 12, color: "var(--accent-red)" }}>{userError}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={() => setUserModalOpen(false)}>İptal</button>
          <button className="btn btn-primary" onClick={() => void saveUserForm()}>Kaydet</button>
        </div>
      </ActionModal>
    </div>
  );
}
