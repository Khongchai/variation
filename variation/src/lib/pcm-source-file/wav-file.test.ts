import { describe, expect, it } from "vitest";
import { WavSourceFile } from "./wav-file";

const FILE_BYTES = 1000;
const PREFIX_BYTES = 44;
const PREFIX_MARK = 0xee;
const READ_FROM = 100;
const READ_BYTES = 300;
const TAIL_BYTES = 40;
const SLICE_BYTES = 256;

function buildCountingFile(name = "counting.wav") {
  return new File(
    [Uint8Array.from({ length: FILE_BYTES }, (_, i) => i % 251)],
    name,
  );
}

function expectedBytes(from: number, to: number) {
  return Uint8Array.from({ length: to - from }, (_, i) => (from + i) % 251);
}

describe("WavSourceFile.readInto", () => {
  it("fills a view that starts after a prefix and leaves the prefix untouched", async () => {
    const source = new WavSourceFile(buildCountingFile());
    const buffer = new Uint8Array(PREFIX_BYTES + READ_BYTES).fill(PREFIX_MARK);
    const read = await source.readInto(
      READ_FROM,
      buffer.subarray(PREFIX_BYTES),
    );
    const whole = new Uint8Array(read.buffer);
    expect(read.byteOffset).toBe(PREFIX_BYTES);
    expect(read).toEqual(expectedBytes(READ_FROM, READ_FROM + READ_BYTES));
    expect(
      whole.subarray(0, PREFIX_BYTES).every((b) => b === PREFIX_MARK),
    ).toBe(true);
  });

  it("returns a shorter view at the end of the file and an empty one past it", async () => {
    const source = new WavSourceFile(buildCountingFile());
    const tailStart = FILE_BYTES - TAIL_BYTES;
    const tail = await source.readInto(tailStart, new Uint8Array(READ_BYTES));
    const past = await source.readInto(FILE_BYTES, new Uint8Array(READ_BYTES));
    expect(tail).toEqual(expectedBytes(tailStart, FILE_BYTES));
    expect(past.byteLength).toBe(0);
  });

  it("takes ownership of the caller's buffer, so callers reuse the returned one", async () => {
    const source = new WavSourceFile(buildCountingFile());
    const original = new Uint8Array(SLICE_BYTES);
    let buffer = original;
    const collected: number[] = [];
    for (let offset = 0; offset < FILE_BYTES; offset += SLICE_BYTES) {
      const read = await source.readInto(offset, buffer);
      collected.push(...read);
      buffer = new Uint8Array(read.buffer);
    }
    expect(original.byteLength).toBe(0);
    expect(Uint8Array.from(collected)).toEqual(expectedBytes(0, FILE_BYTES));
  });
});
