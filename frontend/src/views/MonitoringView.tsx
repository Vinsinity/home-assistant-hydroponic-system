import type { GrowOsState, NavSection } from "../types";
import { CornerCoverageCard } from "../components/CornerCoverageCard";
import { ChannelChartsGrid } from "../components/ChannelChartsGrid";
import { CameraGridCard } from "../components/CameraGridCard";

interface Props {
  data: GrowOsState;
  token: string;
  onNavigate?: (section: NavSection) => void;
}

export function MonitoringView({ data, token, onNavigate }: Props) {
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <ChannelChartsGrid data={data} token={token} />
      <CornerCoverageCard coverage={data.coverage} onOpenDevices={() => onNavigate?.("iot")} />
      <CameraGridCard cameras={data.cameras} token={token} onOpenNetworkDiscover={() => onNavigate?.("iot")} />
    </div>
  );
}
