export interface AudioFileInfo {
  get durationInSeconds(): number;
  get numberOfChannels(): number;

  get isFloat(): boolean;

  get bytesPerSample(): number;

  get sampleRate(): number;

  get pcmDataSize(): number;

  get header(): Uint8Array;

  get totalFrames(): number;
}
