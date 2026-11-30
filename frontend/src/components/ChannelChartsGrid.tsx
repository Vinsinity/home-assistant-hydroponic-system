import { useEffect, useState } from "react";
import { Activity, Loader2 } from "lucide-react";
import { apiGet } from "../api/client";
import type { GrowOsState } from "../types";

interface ChannelInfo {
  deviceId: string;
  deviceName: string;
  channelId: string;
  channelName: string;
  unit: string;
  value: number | null;
}

interface ChartPointRaw {
  timestamp: number;
  min: number;
  max: number;
  value: number;
  count: number;
}

const COLOR_MAP: Record<string, string> = {
  ph: "#2dd4bf",
  ec: "#fb7185",
  tds: "#f472b6",
  water_temperature: "#38bdf8",
  dissolved_oxygen: "#818cf8",
  air_temperature: "#f59e0b",
  temperature: "#f59e0b",
  humidity: "#38bdf8",
  co2: "#a78bfa",
};

function SingleChannelChart({
  ch,
  hours,
  token,
}: {
  ch: ChannelInfo;
  hours: number;
  token: string;
}) {
  const [points, setPoints] = useState<ChartPointRaw[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const url = `/api/v1/telemetry/chart?device_id=${encodeURIComponent(ch.deviceId)}&channel_id=${encodeURIComponent(ch.channelId)}&hours=${hours}&points=72`;
    apiGet<{ points?: Array<ChartPointRaw | null> }>(url, token)
      .then((res) => {
        if (cancelled) return;
        const valid = (res?.points || []).filter((p): p is ChartPointRaw => p !== null && typeof p.value === "number");
        setPoints(valid);
      })
      .catch(() => {
        if (!cancelled) setPoints([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ch.deviceId, ch.channelId, hours, token]);

  const color = COLOR_MAP[ch.channelId.toLowerCase()] || "#34d399";
  const fmtTime = (ts: number) => {
    const d = new Date(ts * 1000);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const active = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : points[points.length - 1];
  const minVal = points.length ? Math.min(...points.map((p) => p.min ?? p.value)) : null;
  const maxVal = points.length ? Math.max(...points.map((p) => p.max ?? p.value)) : null;

  const width = 460;
  const height = 110;
  const padX = 6;
  const padY = 10;

  let pathD = "";
  let areaD = "";
  const coords: Array<{ x: number; y: number }> = [];
  if (points.length > 0) {
    const vals = points.map((p) => p.value);
    const yMin = Math.min(...vals);
    const yMax = Math.max(...vals);
    const pad = (yMax - yMin || 1) * 0.15;
    const lo = yMin - pad;
    const hi = yMax + pad;
    const toX = (i: number) => padX + (i / Math.max(1, points.length - 1)) * (width - padX * 2);
    const toY = (v: number) => height - padY - ((v - lo) / Math.max(0.0001, hi - lo)) * (height - padY * 2);
    points.forEach((p, i) => coords.push({ x: toX(i), y: toY(p.value) }));
    pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
    areaD = `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;
  }

  return (
    <div className="card" style={{ display: "grid", gap: 8, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{ch.deviceName}</div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{ch.channelName}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 15, fontWeight: 700, color }} className="tabular">
            {active ? Number(active.value.toFixed(2)) : ch.value !== null ? ch.value : "—"}{" "}
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--text-muted)" }}>{ch.unit}</span>
          </div>
          <div style={{ fontSize: 10.5, color: "var(--text-muted)" }} className="tabular">
            {active ? fmtTime(active.timestamp) : "—"}
            {minVal !== null && maxVal !== null ? ` · Min ${Number(minVal.toFixed(2))} / Maks ${Number(maxVal.toFixed(2))}` : ""}
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ height: 96, display: "grid", placeItems: "center" }}>
          <Loader2 size={18} className="spin" style={{ color: "var(--accent-green)" }} />
        </div>
      ) : points.length === 0 ? (
        <div style={{ height: 96, display: "grid", placeItems: "center", fontSize: 12, color: "var(--text-muted)" }}>
          Bu aralıkta kayıt yok
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: "100%", height: 96, display: "block" }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <path d={areaD} fill={color} opacity={0.14} />
          <path d={pathD} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {hoverIdx !== null && coords[hoverIdx] && (
            <circle cx={coords[hoverIdx].x} cy={coords[hoverIdx].y} r={4} fill={color} stroke="#0b1113" strokeWidth={1.5} />
          )}
          {coords.map((c, i) => (
            <rect
              key={i}
              x={c.x - width / Math.max(1, points.length) / 2}
              y={0}
              width={width / Math.max(1, points.length)}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

export function ChannelChartsGrid({ data, token }: { data: GrowOsState; token: string }) {
  const [hours, setHours] = useState<number>(24);

  if (data.sensorChannels.length === 0) {
    return null;
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="card" style={{ padding: "12px 16px" }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <h3>
            <Activity size={16} />
            Kanal Bazlı Canlı Grafikler ({data.sensorChannels.length})
          </h3>
          <div style={{ display: "flex", gap: 4 }}>
            {[
              { label: "1s", h: 1 },
              { label: "6s", h: 6 },
              { label: "24s", h: 24 },
              { label: "7g", h: 168 },
            ].map((opt) => (
              <button
                key={opt.h}
                className={`subtab ${hours === opt.h ? "active" : ""}`}
                style={{ padding: "4px 10px", fontSize: 11.5 }}
                onClick={() => setHours(opt.h)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid-equal-2">
        {data.sensorChannels.map((ch) => (
          <SingleChannelChart
            key={`${ch.deviceId}:${ch.channelId}`}
            ch={ch}
            hours={hours}
            token={token}
          />
        ))}
      </div>
    </div>
  );
}
