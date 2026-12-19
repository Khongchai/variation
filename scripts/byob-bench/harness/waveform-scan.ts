import { PeakBuilder } from "@/lib/waveform/peaks";
import { WaveFormat } from "@/lib/waveform/wave-format";
import { WavSourceFile } from "@/lib/pcm-source-file/wav";
import { ByobFileReader } from "../byob/lib/byob-file-reader";

const SLICE_BYTES = 4 * 1024 * 1024;

export async function scanWithSlices(
  source: WavSourceFile,
  format: WaveFormat,
  samplesPerBin: number,
) {
  const builder = new PeakBuilder(format, samplesPerBin);
  const end = Math.min(source.size, format.dataOffset + format.dataSize);
  for (let offset = format.dataOffset; offset < end; offset += SLICE_BYTES) {
    const slice = await source.slice(
      offset,
      Math.min(end, offset + SLICE_BYTES),
    );
    builder.push(new Uint8Array(slice));
  }
  return builder.finish();
}

export async function scanWithByob(
  source: WavSourceFile,
  format: WaveFormat,
  samplesPerBin: number,
) {
  const builder = new PeakBuilder(format, samplesPerBin);
  const end = Math.min(source.size, format.dataOffset + format.dataSize);
  const reader = new ByobFileReader(
    source.file.slice(format.dataOffset, end),
    SLICE_BYTES,
  );
  for (let chunk = await reader.read(); chunk; chunk = await reader.read()) {
    builder.push(chunk);
  }
  return builder.finish();
}
