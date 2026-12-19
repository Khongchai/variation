import { ImageResponse } from "next/og";

export const alt =
  "variation: hear what MP3 and Opus encoder settings do to a track, live";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COLORS = {
  background: "#2b363c",
  titlebar: "#232d32",
  foreground: "#e3e9ec",
  muted: "#93a3aa",
  lcd: "#0d1417",
  lcdText: "#dcf1fb",
  accent: "#f5a02a",
  accentInk: "#1c1206",
};

const BAR_COUNT = 96;
const PLAYHEAD_BAR = 34;

class Waveform {
  static heights(): number[] {
    return Array.from({ length: BAR_COUNT }, (_, i) => {
      const envelope = 0.35 + 0.65 * Math.abs(Math.sin(i / 11));
      const detail = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.7) * Math.cos(i / 3));
      return Math.max(0.08, envelope * detail);
    });
  }
}

export default function OpengraphImage() {
  const heights = Waveform.heights();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: COLORS.background,
          color: COLORS.foreground,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            height: 96,
            padding: "0 64px",
            background: COLORS.titlebar,
            borderBottom: "2px solid rgba(0,0,0,0.5)",
            fontSize: 44,
            fontWeight: 700,
            letterSpacing: 10,
          }}
        >
          VARIATION
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            padding: "56px 64px",
            gap: 40,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 56,
              fontWeight: 700,
              lineHeight: 1.15,
              maxWidth: 1000,
            }}
          >
            Hear what MP3 and Opus settings do to your track, live.
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              height: 180,
              padding: "0 28px",
              background: COLORS.lcd,
              borderRadius: 6,
              position: "relative",
            }}
          >
            {heights.map((h, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${Math.round(h * 100)}%`,
                  background:
                    i < PLAYHEAD_BAR ? COLORS.accent : "rgba(220,241,251,0.75)",
                  borderRadius: 2,
                }}
              />
            ))}
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 28,
              color: COLORS.muted,
            }}
          >
            <span>Runs in your browser. Files stay on your machine.</span>
            <span style={{ color: COLORS.accent }}>variation.app</span>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
