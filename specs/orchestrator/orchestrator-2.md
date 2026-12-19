# Orchestrator II Design

This spec defines the behavior for gapless orchestrator. This orchestrator guarantees seamless codec switch across all possible codecs.

# Problem with Orchestrator I

![](orchestrator-1.png)

Orchestrator 1's implementation tied the worklet to the codec pipeline and then collectively treat them as an immutable "AudioPipeline". This is inflexible. The orchestrator now can't touch the `interaction` between any part of this audio pipeline. It is closed off. The orchestrator can only perform operations through direct interactions with the exposed components:

```ts
export type AudioPipeline = {
  context: AudioContext;
  codecBridge: Mp3CodecWorkerBridge;
  workletBridge: AudioWorkletNodeBridge;
  waveFileReader: WaveFileReader;
  buffer: AudioBuffer;
  samplesReader: SamplesReader;
}
```

The aforementioned "turning codec off" is an interaction between the audio pipeline and the codec. The purpose of the orchestrator is to do THAT and more. Closed off interactions like this hints at a possible improvement in the design. 

Another reason we need orchestrator 2 is the ability to swap codec on the fly and interpolate chunks as the old codec transitions out to eliminate pops. 

# Orchestrator 2

Orchestrator 2 decouples the Audiopipline into 3 distinct parts: codec, buffer, and worklet. Codec and buffer will also live in the orchestrator and therefore make the communications between them more modular.

![](orchestrator-2.png)

Draft

```ts
  public async test() {
    let totalInterpolation = CHUNK_SIZE_IN_SAMPLES * 10;
    let interpolated = 0;
    const workletBridge = await AudioWorkletNodeBridge.create({
      context,
      inputChannelCount: reader.header.numberOfChannels,
      outputChannelCount: reader.header.numberOfChannels,
      requestNextChunk: async (
        chunkIndex: number,
      ): Promise<Float32Array[][]> => {
        const offset = chunkIndex * CHUNK_SIZE_IN_SAMPLES;
        const read1 = buffer1.readChunk(offset, offset + CHUNK_SIZE_IN_SAMPLES);
        if (!bufferNext) return [read1];

        const read2 = bufferNext.readChunk(
          offset,
          offset + CHUNK_SIZE_IN_SAMPLES,
        );

        const interpolated = interpolateChunks(
          read1,
          read2,
          interpolated,
          totalInterolation,
        );
        interpolated += read1.length;

        return [interpolated];
      },
    });
  }
```