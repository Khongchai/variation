import { WAV_HEADER_BYTES, WavBitDepth, WavOptions } from "./types";

const FORMAT_PCM = 1;
const FORMAT_IEEE_FLOAT = 3;

export function wavHeader(
  dataBytes: number,
  sampleRate: number,
  channels: number,
  bitDepth: WavBitDepth,
): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  const blockAlign = channels * (bitDepth / 8);
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(
    20,
    WavOptions.isFloat(bitDepth) ? FORMAT_IEEE_FLOAT : FORMAT_PCM,
    true,
  );
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(buffer);
}
