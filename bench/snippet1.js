// @ts-nocheck
// 602 ms (-O0), 100ms (-O3), 300ms (lamejs)
// no buffering
// process rate = 9091.32 samples per millisecond -- more than enough.
// 10,000ms of audio gets processed within 100ms for -03, that's 1% of the original time.
const data = await ctx.decodeAudioData(buf);
const processed = lame.process(
    data.getChannelData(0),
    data.getChannelData(1),
);
const remaining = lame.flush();
const result = new Uint8Array(processed.length + remaining.length);
result.set(processed, 0);
result.set(remaining, processed.length);