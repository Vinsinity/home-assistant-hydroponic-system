import { useEffect, useMemo, useState } from "react";
import { apiGet } from "../api/client";
import type { GrowOsState } from "../types";

interface ChartPointRaw {
  timestamp: number;
  value: number;
}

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

export function InlineMetricChart({
  metricKey,
  sensorChannels,
  token,
}: {
  metricKey: string;
  sensorChannels: GrowOsState["sensorChannels"];
  token: string;
}) {
  const matched = useMemo(() => matchChannels(metricKey, sensorChannels), [metricKey, sensorChannels]);
  const [seriesList, setSeriesList] = useState<SeriesData[]>([]);

  useEffect(() => {
    if (!token || matched.length === 0) {
      setSeriesList([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      matched.map(async (ch, idx) => {
        try {
          const url = `/api/v1/telemetry/chart?device_id=${encodeURIComponent(ch.deviceId)}&channel_id=${encodeURIComponent(ch.channelId)}&hours=24&points=48`;
          const res = await apiGet<{ points?: Array<ChartPointRaw | null> }>(url, token);
          const valid = (res?.points || []).filter(
            (p): p is ChartPointRaw => p !== null && typeof p.value === "number" && Number.isFinite(p.value)
          );
          return {
            id: `${ch.deviceId}:${ch.channelId}`,
            label: ch.deviceName,
            color: SERIES_COLORS[idx % SERIES_COLORS.length],
            latest: valid.length > 0 ? valid[valid.length - 1].value : ch.value,
            points: valid,
          };
        } catch {
          return {
            id: `${ch.deviceId}:${ch.channelId}`,
            label: ch.deviceName,
            color: SERIES_COLORS[idx % SERIES_COLORS.length],
            latest: ch.value,
            points: [],
          };
        }
      })
    ).then((results) => {
      if (!cancelled) setSeriesList(results);
    });
    return () => {
      cancelled = true;
    };
  }, [matched, token]);

  const nonEmpty = seriesList.filter((s) => s.points.length > 1);
  if (matched.length === 0) return null;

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
