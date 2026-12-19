import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POSITION_REPORTS_PER_SECOND } from "@/lib/codec-orchestrator/native-to-webview-audio/worker/config";
import { WaveformView } from "@/lib/waveform/protocol.type";
import { WaveformSeekController } from "./WaveformSeek";

const WIDTH = 1000;
const FRAME_MS = 1000 / 60;
const POSITION_REPORT_MS = 1000 / POSITION_REPORTS_PER_SECOND;
const PLAY_START_SECONDS = 10;
const SETTLE_SECONDS = 2;
const SCROLL_WINDOW_SECONDS = 1;
const MIN_SCROLLED_BINS = 800;

class FakeBridge {
  public views: WaveformView[] = [];
  public setView(view: WaveformView) {
    this.views.push(view);
  }
  public get last() {
    return this.views[this.views.length - 1];
  }
}

function setup() {
  let now = 0;
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const bridge = new FakeBridge();
  const seeks: number[] = [];
  const controller = new WaveformSeekController(bridge as never, (s) =>
    seeks.push(s),
  );
  controller.setInfo({
    totalBins: 60 * 882,
    samplesPerBin: 50,
    sampleRate: 44100,
    durationSeconds: 60,
  });
  controller.resize(WIDTH, 72, 1);
  const step = (ms = FRAME_MS) => {
    now += ms;
    const pending = frames.splice(0);
    for (const cb of pending) cb(now);
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds * 1000; t += FRAME_MS) step();
  };
  const stepFramesAndReportPlaybackPosition = (
    fromSeconds: number,
    seconds: number,
  ) => {
    let sinceReport = POSITION_REPORT_MS;
    for (let t = 0; t < seconds * 1000; t += FRAME_MS) {
      if (sinceReport >= POSITION_REPORT_MS) {
        controller.reportPosition(fromSeconds + t / 1000);
        sinceReport = 0;
      }
      step();
      sinceReport += FRAME_MS;
    }
  };
  const playheadX = () => bridge.last.playheadBin - bridge.last.scrollBin;
  return {
    controller,
    bridge,
    seeks,
    step,
    run,
    stepFramesAndReportPlaybackPosition,
    playheadX,
  };
}

describe("WaveformSeekController follow", () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => vi.restoreAllMocks());

  it("centers the playhead shortly after play begins", () => {
    const s = setup();
    s.controller.reportPosition(10);
    s.controller.setPlaying(true);
    s.run(1.5);
    expect(Math.abs(s.playheadX() - WIDTH / 2)).toBeLessThan(2);
  });

  it("holds the playhead at center while the view scrolls with positions reported during playback", () => {
    const s = setup();
    s.controller.reportPosition(PLAY_START_SECONDS);
    s.controller.setPlaying(true);
    s.stepFramesAndReportPlaybackPosition(PLAY_START_SECONDS, SETTLE_SECONDS);
    const before = s.bridge.last.scrollBin;
    s.stepFramesAndReportPlaybackPosition(
      PLAY_START_SECONDS + SETTLE_SECONDS,
      SCROLL_WINDOW_SECONDS,
    );
    expect(s.bridge.last.scrollBin).toBeGreaterThan(before + MIN_SCROLLED_BINS);
    expect(Math.abs(s.playheadX() - WIDTH / 2)).toBeLessThan(2);
  });

  it("eases into place rather than jumping after a paused seek", () => {
    const s = setup();
    s.controller.reportPosition(5);
    s.run(1.5);
    s.controller.wheel(3000);
    const start = s.bridge.last.scrollBin;
    s.controller.reportPosition(30);
    s.step();
    s.step();
    const early = s.bridge.last.scrollBin;
    s.run(1.5);
    const target = Math.round(30 * 882 - WIDTH / 2);
    expect(early).not.toBe(start);
    expect(Math.abs(early - target)).toBeGreaterThan(200);
    expect(Math.abs(s.bridge.last.scrollBin - target)).toBeLessThan(2);
  });
});
