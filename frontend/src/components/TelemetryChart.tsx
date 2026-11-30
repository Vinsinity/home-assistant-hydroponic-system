import { useState } from "react";
import { Activity } from "lucide-react";
import type { ChartPoint, SensorMetric } from "../types";

type MetricKey = "vpd" | "temp" | "rh" | "co2" | "ph" | "ec";

const METRIC_META: Record<
  MetricKey,
  { label: string; unit: string; color: string; minBand: number; maxBand: number }
> = {
  vpd: { label: "VPD", unit: "kPa", color: "#34d399", minBand: 1.1, maxBand: 1.45 },
  temp: { label: "Sıcaklık", unit: "°C", color: "#f59e0b", minBand: 22.5, maxBand: 27.0 },
  rh: { label: "Bağıl Nem", unit: "%", color: "#38bdf8", minBand: 50, maxBand: 62 },
  co2: { label: "CO₂", unit: "ppm", color: "#a78bfa", minBand: 800, maxBand: 1150 },
  ph: { label: "pH", unit: "pH", color: "#2dd4bf", minBand: 5.6, maxBand: 6.1 },
  ec: { label: "EC", unit: "mS/cm", color: "#fb7185", minBand: 1.7, maxBand: 2.2 },
};

interface Props {
  data: ChartPoint[];
  metrics?: SensorMetric[];
}

export function TelemetryChart({ data, metrics }: Props) {
  const [selected, setSelected] = useState<MetricKey>("vpd");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const baseMeta = METRIC_META[selected];
  const metricMatch = metrics?.find(
    (m) =>
      (selected === "temp" && (m.key === "air_temperature" || m.key === "temperature")) ||
      (selected === "rh" && m.key === "humidity") ||
      m.key === selected
  );
  const meta = {
    ...baseMeta,
    minBand: metricMatch?.target_min ?? baseMeta.minBand,
    maxBand: metricMatch?.target_max ?? baseMeta.maxBand,
  };

  if (!data || data.length === 0) {
    return (
      <div className="card">
        <div className="card-head">
          <h3>
            <Activity size={16} />
            24 Saatlik Telemetri Trendi
          </h3>
        </div>
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Henüz grafik için yeterli telemetri örneği birikmedi.
        </p>
      </div>
    );
  }

  const values = data.map((d) => d[selected]);
  const rawMin = Math.min(...values, meta.minBand);
  const rawMax = Math.max(...values, meta.maxBand);
  const pad = (rawMax - rawMin || 1) * 0.18;
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;

  const width = 640;
  const height = 200;
  const padX = 10;
  const padY = 14;

  const toX = (i: number) => padX + (i / Math.max(1, data.length - 1)) * (width - padX * 2);
  const toY = (v: number) =>
    height - padY - ((v - yMin) / Math.max(0.0001, yMax - yMin)) * (height - padY * 2);

  const pathD = data
    .map((pt, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(pt[selected]).toFixed(1)}`)
    .join(" ");

  const bandTop = toY(meta.maxBand);
  const bandBottom = toY(meta.minBand);
  const activePoint = hoverIdx !== null ? data[hoverIdx] : data[data.length - 1];

  return (
    <div className="card">
      <div className="card-head" style={{ flexWrap: "wrap" }}>
        <h3>
          <Activity size={16} />
          24 Saatlik Trend ·{" "}
          <span style={{ color: meta.color }} className="tabular">
            {activePoint[selected]} {meta.unit}
          </span>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 400 }}>
            ({activePoint.time} · aralık: {data[0].time}–{data[data.length - 1].time}, {data.length} nokta)
          </span>
        </h3>
        <div style={{ display: "flex", gap: 3, flexWrap: "nowrap", overflowX: "auto" }}>
          {(Object.keys(METRIC_META) as MetricKey[]).map((key) => (
            <button
              key={key}
              className={`subtab ${selected === key ? "active" : ""}`}
              style={{ padding: "3px 7px", fontSize: 11, whiteSpace: "nowrap" }}
              onClick={() => setSelected(key)}
            >
              {METRIC_META[key].label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ position: "relative", width: "100%" }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: "100%", height: 210, display: "block", overflow: "visible" }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Target band */}
          <rect
            x={padX}
            y={bandTop}
            width={width - padX * 2}
            height={Math.max(2, bandBottom - bandTop)}
            fill="rgba(52, 211, 153, 0.09)"
            rx={4}
          />
          <line
            x1={padX}
            x2={width - padX}
            y1={bandTop}
            y2={bandTop}
            stroke="rgba(52, 211, 153, 0.3)"
            strokeDasharray="4 4"
          />
          <line
            x1={padX}
            x2={width - padX}
            y1={bandBottom}
            y2={bandBottom}
            stroke="rgba(52, 211, 153, 0.3)"
            strokeDasharray="4 4"
          />

          {/* Line */}
          <path d={pathD} fill="none" stroke={meta.color} strokeWidth={2.4} strokeLinecap="round" />

          {/* Interactive hover points */}
          {data.map((pt, i) => {
            const cx = toX(i);
            const cy = toY(pt[selected]);
            const isHovered = hoverIdx === i;
            return (
              <g key={pt.time} onMouseEnter={() => setHoverIdx(i)}>
                <rect
                  x={cx - width / data.length / 2}
                  y={0}
                  width={width / data.length}
                  height={height}
                  fill="transparent"
                />
                {isHovered && (
                  <>
                    <line
                      x1={cx}
                      x2={cx}
                      y1={padY}
                      y2={height - padY}
                      stroke="rgba(255,255,255,0.18)"
                    />
                    <circle cx={cx} cy={cy} r={5} fill={meta.color} stroke="#090d0e" strokeWidth={2} />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
          color: "var(--text-muted)",
          marginTop: 6,
        }}
      >
        <span>{data[0].time}</span>
        <span>
          Hedef Bant: {meta.minBand} – {meta.maxBand} {meta.unit}
        </span>
        <span>{data[data.length - 1].time}</span>
      </div>
    </div>
  );
}
