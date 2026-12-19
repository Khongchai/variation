import { describe, expect, test } from "vitest";
import { RealtimeAudioBuffer } from "./realtime-audio-buffer";

function createBufferFedFromQueue(
  bufferSize: number,
  channelCount: number,
  minDistance: number,
  chunks: Float32Array[][],
) {
  const queue = [...chunks];
  return new RealtimeAudioBuffer(bufferSize, channelCount, minDistance, () =>
    Promise.resolve(queue.shift() ?? null),
  );
}

function waitUntilFilled(buf: RealtimeAudioBuffer) {
  return buf.waitFor((e) => e.type === "buffer-filled");
}

async function fillFromStart(buf: RealtimeAudioBuffer) {
  const filled = waitUntilFilled(buf);
  void buf.maybeRequestNext();
  await filled;
}

async function readAndWaitForRefill(
  buf: RealtimeAudioBuffer,
  from: number,
  to: number,
) {
  const filled = waitUntilFilled(buf);
  const out = buf.readChunk(from, to);
  await filled;
  return out;
}

describe("Audio buffer test", () => {
  test("Should hold a full buffer of samples for every channel", async () => {
    const channelCount = 2;
    const float32ArraySize = 10;
    const minDistance = 3;
    const full = Float32Array.from({ length: float32ArraySize }, (_, i) => i);
    const buf = createBufferFedFromQueue(
      float32ArraySize,
      channelCount,
      minDistance,
      [[full, full.map((x) => -x)]],
    );

    await fillFromStart(buf);
    const out = buf.readChunk(0, float32ArraySize);

    expect(out.length).toBe(channelCount);
    expect(out[0]).toEqual(full);
    expect(out[1]).toEqual(full.map((x) => -x));
  });

  test("Should reject a minimum distance that does not fit in the buffer", () => {
    expect(
      () => new RealtimeAudioBuffer(5, 1, 5, () => Promise.resolve(null)),
    ).toThrow();
  });

  test("Should be able to read linear chunk", async () => {
    const buf = createBufferFedFromQueue(10, 1, 3, [
      [new Float32Array([0, 1, 2, 3, 4])],
    ]);

    await fillFromStart(buf);
    const out1 = buf.readChunk(0, 2);
    const out2 = buf.readChunk(2, 4);

    expect(out1[0].length).toBe(2);
    expect(out1[0]).toEqual(new Float32Array([0, 1]));
    expect(out2[0].length).toBe(2);
    expect(out2[0]).toEqual(new Float32Array([2, 3]));
  });

  test("Should be able to read wrapped chunk", async () => {
    const buf = createBufferFedFromQueue(5, 1, 3, [
      [new Float32Array([0, 1, 2, 3, 4])],
      [new Float32Array([5, 6, 7])],
    ]);

    await fillFromStart(buf);
    await readAndWaitForRefill(buf, 0, 3);
    const wrappedOut = buf.readChunk(4, 5 + 3);

    expect(wrappedOut[0].length).toBe(4);
    expect(wrappedOut[0]).toEqual(new Float32Array([4, 5, 6, 7]));
  });

  test("When receiving chunk that will cause wrap, should split chunk into two parts.", async () => {
    const buf = createBufferFedFromQueue(10, 1, 3, [
      [new Float32Array(7).fill(7)],
      [new Float32Array(5).fill(5)],
    ]);

    await fillFromStart(buf);
    await readAndWaitForRefill(buf, 0, 5);

    expect(buf.positions).toEqual([5, 12, 6]);
    expect(buf.readChunk(5, 12)[0]).toEqual(
      new Float32Array([7, 7, 5, 5, 5, 5, 5]),
    );
  });

  test("Read buffer should be independent of write buffer", async () => {
    const buf = createBufferFedFromQueue(10, 1, 3, [
      [new Float32Array(5).fill(5)],
      [new Float32Array(1).fill(1)],
    ]);

    await fillFromStart(buf);
    const out = await readAndWaitForRefill(buf, 0, 5);

    expect(out[0]).toEqual(new Float32Array(5).fill(5));
    expect(buf.readOffset).toBe(5);
    expect(buf.positions[1]).toBe(6);
  });
});
