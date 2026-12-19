export type OpusPacketMode = "SILK" | "Hybrid" | "CELT";
export type OpusPacketBandwidth = "NB" | "MB" | "WB" | "SWB" | "FB";

export type OpusPacketInfo = {
  mode: OpusPacketMode;
  bandwidth: OpusPacketBandwidth;
  bandwidthKHz: number;
  stereo: boolean;
};

const BANDWIDTH_KHZ: Record<OpusPacketBandwidth, number> = {
  NB: 4,
  MB: 6,
  WB: 8,
  SWB: 12,
  FB: 20,
};

const CONFIG_TABLE: Array<[OpusPacketMode, OpusPacketBandwidth]> = [
  ["SILK", "NB"],
  ["SILK", "NB"],
  ["SILK", "NB"],
  ["SILK", "NB"],
  ["SILK", "MB"],
  ["SILK", "MB"],
  ["SILK", "MB"],
  ["SILK", "MB"],
  ["SILK", "WB"],
  ["SILK", "WB"],
  ["SILK", "WB"],
  ["SILK", "WB"],
  ["Hybrid", "SWB"],
  ["Hybrid", "SWB"],
  ["Hybrid", "FB"],
  ["Hybrid", "FB"],
  ["CELT", "NB"],
  ["CELT", "NB"],
  ["CELT", "NB"],
  ["CELT", "NB"],
  ["CELT", "WB"],
  ["CELT", "WB"],
  ["CELT", "WB"],
  ["CELT", "WB"],
  ["CELT", "SWB"],
  ["CELT", "SWB"],
  ["CELT", "SWB"],
  ["CELT", "SWB"],
  ["CELT", "FB"],
  ["CELT", "FB"],
  ["CELT", "FB"],
  ["CELT", "FB"],
];

export function parseOpusToc(packet: Uint8Array): OpusPacketInfo | null {
  if (packet.length === 0) return null;
  const toc = packet[0];
  const got = CONFIG_TABLE[toc >> 3];
  return {
    mode: got[0],
    bandwidth: got[1],
    bandwidthKHz: BANDWIDTH_KHZ[got[1]],
    stereo: ((toc >> 2) & 1) === 1,
  };
}

export function samePacketInfo(
  a: OpusPacketInfo | null,
  b: OpusPacketInfo | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.mode === b.mode && a.bandwidth === b.bandwidth && a.stereo === b.stereo
  );
}
