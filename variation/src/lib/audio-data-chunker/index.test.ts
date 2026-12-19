import { describe, expect, test } from "vitest";
import { AudioDataChunker } from ".";
import { InvalidChannelCount } from "../error";

describe("AudioDataChunker test", () => {
  test("Given data exact multiple of channel size, should always output correct length", () => {
    const channelCount = 2;
    // 128 * 45 = 5760
    const chunkSize = 5760;
    const cb = new AudioDataChunker(channelCount, chunkSize);

    const all = [
      ...cb.chunk([
        new Float32Array(chunkSize * 5),
        new Float32Array(chunkSize * 5),
      ]),
    ];
    expect(all.length).toBe(5);
    expect(all.every((x) => x.length === channelCount)).toBe(true);
    for (const chunk of all) {
      expect(chunk.every((x) => x.length === chunkSize)).toBe(true);
    }
  });

  test("Given data not multiple of channel size, left over should be output in the next run", () => {
    const channelCount = 1;
    const chunkSize = 2;
    const cb = new AudioDataChunker(channelCount, chunkSize);

    const all1 = [...cb.chunk([new Float32Array([1, 2, 3])])];
    const all2 = [...cb.chunk([new Float32Array([4, 5, 6])])];
    const all3 = [...cb.chunk([new Float32Array([7])])];
    const all4 = [...cb.chunk([new Float32Array([8])])];
    expect(all1.length).toBe(1);
    expect(all2.length).toBe(2);
    expect(all3.length).toBe(0);
    expect(all4.length).toBe(1);
    const channel = 0;
    expect([...all1[0][channel]]).toEqual([1, 2]);
    expect([...all2[0][channel]]).toEqual([3, 4]);
    expect([...all2[1][channel]]).toEqual([5, 6]);
    expect([...all4[0][channel]]).toEqual([7, 8]);
  });

  test("Leftover and remainder both non-zero: no samples dropped or duplicated", () => {
    const channelCount = 1;
    const chunkSize = 4;
    const cb = new AudioDataChunker(channelCount, chunkSize);

    // p=0, remaining=1 -> leftover [5]
    const all1 = [...cb.chunk([new Float32Array([1, 2, 3, 4, 5])])];
    // p=1, remaining=2 -> consumes [6,7,8], leftover should be [9,10]
    const all2 = [...cb.chunk([new Float32Array([6, 7, 8, 9, 10])])];
    // flush the leftover with two more samples
    const all3 = [...cb.chunk([new Float32Array([11, 12])])];

    const ch = 0;
    expect([...all1[0][ch]]).toEqual([1, 2, 3, 4]);
    expect([...all2[0][ch]]).toEqual([5, 6, 7, 8]);
    // 9 and 10 must survive (previously 9 was dropped, 10 paired with garbage)
    expect([...all3[0][ch]]).toEqual([9, 10, 11, 12]);
  });

  test("Accumulate until it produces 2 chunks with no left over", () => {
    const channelCount = 1;
    const chunkSize = 4;
    const cb = new AudioDataChunker(channelCount, chunkSize);
    const all1 = [...cb.chunk([new Float32Array([1, 2, 3, 4, 5])])];
    expect(all1.length).toBe(1);
    const all2 = [...cb.chunk([new Float32Array([6, 7, 8, 9, 10])])];
    expect(all2.length).toBe(1);
    const all3 = [...cb.chunk([new Float32Array([11, 12, 13, 14, 15])])];
    expect(all3.length).toBe(1);
    const all4 = [...cb.chunk([new Float32Array([16, 17, 18, 19, 20])])];
    expect(all4.length).toBe(2);
    const all5 = [...cb.chunk([new Float32Array([21, 22, 23, 24, 25])])];
    expect(all5.length).toBe(1);
  });

  test("When channel count not match, should throw error", () => {
    const channelCount = 2;
    const chunkSize = 2;
    const cb = new AudioDataChunker(channelCount, chunkSize);
    expect(() => cb.chunk([new Float32Array([1, 2, 3])]).next()).toThrow(
      InvalidChannelCount,
    );
  });

  test(`Edge case: always with remainder`, () => {
    const channelCount = 1;
    const chunkSize = 2;
    const cb = new AudioDataChunker(channelCount, chunkSize);

    const first = [new Float32Array(1)];
    expect(() => [...cb.chunk(first)]).not.toThrow();
    const second = [new Float32Array(2)];
    expect(() => [...cb.chunk(second)]).not.toThrow();
    const third = [new Float32Array(5)];
    expect(() => [...cb.chunk(third)]).not.toThrow();
  });

  test("After reset, leftover from before the reset is not prepended to the next chunk", () => {
    const channelCount = 1;
    const chunkSize = 2;
    const cb = new AudioDataChunker(channelCount, chunkSize);

    const beforeReset = [...cb.chunk([new Float32Array([1, 2, 3])])];
    expect(beforeReset.length).toBe(1);
    expect(cb.inspectLeftOver()).toBe(1);
    cb.reset();
    const afterReset = [...cb.chunk([new Float32Array([4, 5])])];

    expect(cb.inspectLeftOver()).toBe(0);
    expect(afterReset.length).toBe(1);
    expect([...afterReset[0][0]]).toEqual([4, 5]);
  });
});
