import { describe, expect, it } from "vitest";
import { createFileEncoder } from "./create";
import { OpusEncOptions } from "./types";

function sine(frequency: number, from: number, length: number, rate: number) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = 0.5 * Math.sin((2 * Math.PI * frequency * (from + i)) / rate);
  }
  return out;
}

function ascii(bytes: Uint8Array, from: number, length: number) {
  return String.fromCharCode(...bytes.subarray(from, from + length));
}

describe("OggOpusFileEncoder", () => {
  // 44.1k on purpose: not a valid libopus rate, so this also proves
  // libopusenc's internal resampling — no rate snapping on the export path.
  const RATE = 44100;

  it("encodes arbitrary-length PCM into a valid Ogg Opus stream", async () => {
    const encoder = await createFileEncoder({
      ...OpusEncOptions.ok(RATE, 2),
      bitrateBps: 96_000,
    });

    const chunks: Uint8Array[] = [];
    // deliberately not a valid opus frame size — libopusenc re-frames internally
    const hop = 1234;
    const totalSamples = RATE; // 1 second
    for (let from = 0; from < totalSamples; from += hop) {
      const length = Math.min(hop, totalSamples - from);
      const left = sine(440, from, length, RATE);
      const right = sine(880, from, length, RATE);
      chunks.push(encoder.encode([left, right]));
    }
    chunks.push(encoder.finish());
    encoder.free();

    const out = new Uint8Array(
      chunks.reduce((total, chunk) => total + chunk.byteLength, 0),
    );
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }

    // Ogg capture pattern, then the OpusHead ID header as the first packet
    // (page header is 27 bytes + 1 lacing byte for a single small packet).
    expect(ascii(out, 0, 4)).toBe("OggS");
    expect(ascii(out, 28, 8)).toBe("OpusHead");

    const opusHead = 28;
    const channelCount = out[opusHead + 9];
    const preSkip = out[opusHead + 10] | (out[opusHead + 11] << 8);
    const inputSampleRate =
      (out[opusHead + 12] |
        (out[opusHead + 13] << 8) |
        (out[opusHead + 14] << 16) |
        (out[opusHead + 15] << 24)) >>>
      0;
    expect(channelCount).toBe(2);
    // pre-skip is the encoder lookahead in 48kHz samples; always > 0
    expect(preSkip).toBeGreaterThan(0);
    // the original input rate is preserved in the header even though the
    // stream itself is 48kHz
    expect(inputSampleRate).toBe(RATE);

    // 1s of 96kbps stereo should be roughly 12kB of payload; anything in this
    // ballpark means real audio packets came through, not just headers.
    expect(out.byteLength).toBeGreaterThan(8_000);
  });

  it("rejects encode() after finish()", async () => {
    const encoder = await createFileEncoder(OpusEncOptions.ok(RATE, 1));
    encoder.encode([sine(440, 0, 100, RATE)]);
    encoder.finish();
    expect(() => encoder.encode([sine(440, 0, 100, RATE)])).toThrow();
    encoder.free();
  });
});
