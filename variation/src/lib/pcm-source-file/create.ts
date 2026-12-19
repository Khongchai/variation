import { OPFSFile } from "./opfs-file";
import { PCMSourceFile } from "./source";
import { WavSourceFile } from "./wav-file";

const DECODED_EXTENSIONS = ["mp3", "opus", "ogg", "flac"];
const MIN_WAV_BYTES = 44;

export type RejectedFile = { file: File; reason: string };

export type PcmSourceFilesEvents = {
  onProgress?: (file: File, ratio: number) => void;
  onFileDone?: (file: File) => void;
};

export type PcmSourceFilesResult = {
  sources: PCMSourceFile[];
  rejected: RejectedFile[];
};

async function createPcmSourceFile(
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<PCMSourceFile> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "wav") {
    if (file.size <= MIN_WAV_BYTES) throw new Error("file is too short");
    return new WavSourceFile(file);
  }
  if (DECODED_EXTENSIONS.includes(extension)) {
    return OPFSFile.create(file, onProgress);
  }
  throw new Error("not WAV, FLAC, MP3 or Opus");
}

export async function createPcmSourceFiles(
  files: File[],
  { onProgress, onFileDone }: PcmSourceFilesEvents = {},
): Promise<PcmSourceFilesResult> {
  const cores = navigator.hardwareConcurrency || 1;
  let i = 0;
  const results: (PCMSourceFile | RejectedFile)[] = [];
  await Promise.all(
    Array.from({ length: Math.min(cores, files.length) }, async () => {
      while (i < files.length) {
        const index = i++;
        const file = files[index];
        try {
          results[index] = await createPcmSourceFile(file, (ratio) =>
            onProgress?.(file, ratio),
          );
        } catch (error) {
          results[index] = {
            file,
            reason: error instanceof Error ? error.message : String(error),
          };
        }
        onFileDone?.(file);
      }
    }),
  );
  return {
    sources: results.filter((r) => r instanceof PCMSourceFile),
    rejected: results.filter(
      (r): r is RejectedFile => !(r instanceof PCMSourceFile),
    ),
  };
}
