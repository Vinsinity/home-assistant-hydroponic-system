import { useEffect, useMemo, useState } from "react";
import type { GrowOsState } from "../types";

export interface ChartPointRaw {
  timestamp: number;
  value: number;
}

export type ChartsMap = Record<string, ChartPointRaw[]>;

interface SeriesData {
  id: string;
  label: string;
  color: string;
  latest: number | null;
  points: ChartPointRaw[];
}

const SERIES_COLORS = ["#2dd4bf", "#f59e0b", "#38bdf8", "#a78bfa", "#fb7185", "#34d399"];

function isActuatorEnv(deviceName: string): boolean {
  const n = deviceName.toLowerCase();
  return n.includes("dreo") || n.includes("nemlendirici") || n.includes("baymak") || n.includes("klima") || n.includes("ac freedom");
}

function matchChannels(metricKey: string, channels: GrowOsState["sensorChannels"]) {
  return channels.filter((ch) => {
    const cid = ch.channelId.toLowerCase();
    if (metricKey === "ph") return cid === "ph";
    if (metricKey === "ec") return cid === "ec";
    if (metricKey === "tds") return cid === "tds";
    if (metricKey === "water_temperature") return cid === "water_temperature";
    if (metricKey === "dissolved_oxygen") return cid === "dissolved_oxygen";
    if (metricKey === "co2") return cid === "co2" || cid.includes("co2");
    if (metricKey === "air_temperature") {
      if (isActuatorEnv(ch.deviceName)) return false;
      return cid === "air_temperature" || cid === "temperature" || cid.endsWith(".tc");
    }
    if (metricKey === "humidity") {
      if (isActuatorEnv(ch.deviceName)) return false;
      return cid === "humidity" || cid === "rh" || cid === "hum" || cid.endsWith(".rh");
    }
    return false;
  });
}

/** Single persistent WebSocket for all live 24h charts in Cockpit. */
export function useChartsWebSocket(token: string): ChartsMap {
  const [chartsMap, setChartsMap] = useState<ChartsMap>({});

  useEffect(() => {
    if (!token) {
      setChartsMap({});
      return;
    }
    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/api/v1/ws/charts?hours=24&points=48&token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === "snapshot" && msg.charts && typeof msg.charts === "object") {
            setChartsMap(msg.charts);
          } else if (msg?.type === "tick" && Array.isArray(msg.readings)) {
            const ts = Number(msg.timestamp || Math.floor(Date.now() / 1000));
            setChartsMap((prev) => {
              const next: ChartsMap = { ...prev };
              for (const r of msg.readings) {
                if (typeof r?.value !== "number" || !Number.isFinite(r.value)) continue;
                const key = `${r.device_id}:${r.channel_id}`;
                const arr = next[key] || [];
                const last = arr[arr.length - 1];
                if (!last || ts - last.timestamp >= 25) {
                  next[key] = [...arr.slice(-47), { timestamp: ts, value: r.value }];
                }
              }
              return next;
            });
          }
        } catch {
          // ignore malformed ws message
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [token]);

  return chartsMap;
}

export function InlineMetricChart({
  metricKey,
  sensorChannels,
  chartsMap,
}: {
  metricKey: string;
  sensorChannels: GrowOsState["sensorChannels"];
  chartsMap: ChartsMap;
}) {
  const seriesList: SeriesData[] = useMemo(() => {
    if (metricKey === "vpd") {
      const tempChs = matchChannels("air_temperature", sensorChannels);
      const humChs = matchChannels("humidity", sensorChannels);
      if (tempChs.length === 0 || humChs.length === 0) return [];
      const buckets = new Map<number, { temps: number[]; hums: number[] }>();
      const addBucket = (ts: number, kind: "temps" | "hums", val: number) => {
        const key = Math.round(ts / 900) * 900;
        const b = buckets.get(key) || { temps: [], hums: [] };
        b[kind].push(val);
        buckets.set(key, b);
      };
      tempChs.forEach((ch) => {
        const pts = chartsMap[`${ch.deviceId}:${ch.channelId}`] || [];
        pts.forEach((p) => addBucket(p.timestamp, "temps", p.value));
      });
      humChs.forEach((ch) => {
        const pts = chartsMap[`${ch.deviceId}:${ch.channelId}`] || [];
        pts.forEach((p) => addBucket(p.timestamp, "hums", p.value));
      });
      const vpdPoints: ChartPointRaw[] = Array.from(buckets.entries())
        .sort((a, b) => a[0] - b[0])
        .filter(([, b]) => b.temps.length > 0 && b.hums.length > 0)
        .map(([ts, b]) => {
          const t = b.temps.reduce((a, c) => a + c, 0) / b.temps.length;
          const rh = b.hums.reduce((a, c) => a + c, 0) / b.hums.length;
          const svp = 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
          return { timestamp: ts, value: Number((svp * (1 - rh / 100)).toFixed(2)) };
        });
      return vpdPoints.length > 0
        ? [
            {
              id: "vpd:computed",
              label: "Hesaplanan VPD",
              color: "#34d399",
              latest: vpdPoints[vpdPoints.length - 1].value,
              points: vpdPoints,
            },
          ]
        : [];
    }

    const matched = matchChannels(metricKey, sensorChannels);
    return matched.map((ch, idx) => {
      const pts = chartsMap[`${ch.deviceId}:${ch.channelId}`] || [];
      return {
        id: `${ch.deviceId}:${ch.channelId}`,
        label: ch.deviceName,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        latest: ch.value !== null ? ch.value : pts.length > 0 ? pts[pts.length - 1].value : null,
        points: pts,
      };
    });
  }, [metricKey, sensorChannels, chartsMap]);

  if (seriesList.length === 0) return null;

  const nonEmpty = seriesList.filter((s) => s.points.length > 1);
  const width = 260;
  const height = 52;
  const padX = 2;
  const padY = 4;

  const allPts = nonEmpty.flatMap((s) => s.points);
  const minTs = allPts.length ? Math.min(...allPts.map((p) => p.timestamp)) : 0;
  const maxTs = allPts.length ? Math.max(...allPts.map((p) => p.timestamp)) : 1;
  const minVal = allPts.length ? Math.min(...allPts.map((p) => p.value)) : 0;
  const maxVal = allPts.length ? Math.max(...allPts.map((p) => p.value)) : 1;
  const padVal = (maxVal - minVal || 1) * 0.14;
  const lo = minVal - padVal;
  const hi = maxVal + padVal;

  const toX = (ts: number) =>
    padX + ((ts - minTs) / Math.max(1, maxTs - minTs)) * (width - padX * 2);
  const toY = (v: number) =>
    height - padY - ((v - lo) / Math.max(0.0001, hi - lo)) * (height - padY * 2);

  return (
    <div style={{ display: "grid", gap: 4, marginTop: 4 }}>
      {nonEmpty.length > 0 && (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: "100%", height: 50, display: "block", overflow: "visible" }}
        >
          {nonEmpty.map((s, idx) => {
            const d = s.points
              .map((p, i) => `${i === 0 ? "M" : "L"} ${toX(p.timestamp).toFixed(1)} ${toY(p.value).toFixed(1)}`)
              .join(" ");
            return (
              <g key={s.id}>
                {idx === 0 && nonEmpty.length === 1 && (
                  <path
                    d={`${d} L ${toX(s.points[s.points.length - 1].timestamp).toFixed(1)} ${height - padY} L ${toX(s.points[0].timestamp).toFixed(1)} ${height - padY} Z`}
                    fill={s.color}
                    fillOpacity={0.12}
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}
        </svg>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", fontSize: 10.5, color: "var(--text-muted)" }}>
        {seriesList.map((s) => (
          <span key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.color, display: "inline-block" }} />
            <span style={{ maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {s.label}
            </span>
            {s.latest !== null && (
              <strong className="tabular" style={{ color: "var(--text-secondary)" }}>
                {Number(s.latest.toFixed(2))}
              </strong>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
