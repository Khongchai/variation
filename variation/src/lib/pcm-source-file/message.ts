import { OPFSFile } from "./opfs-file";
import { PCMSourceFile } from "./source";
import { WavSourceFile } from "./wav-file";

export type PCMSourceFileMessage =
  | { kind: "wav"; file: File }
  | { kind: "opfs"; file: File; decoded: File };
export const PCMSourceFileMessage = {
  toPcmSourceFile(msg: PCMSourceFileMessage): PCMSourceFile {
    switch (msg.kind) {
      case "wav":
        return new WavSourceFile(msg.file);
      case "opfs":
        return new OPFSFile(msg.file, msg.decoded);
    }
  },
  fromPcmSourceFile(pcmSourceFile: PCMSourceFile): PCMSourceFileMessage {
    if (pcmSourceFile instanceof WavSourceFile) {
      return { kind: "wav", file: pcmSourceFile.file };
    }
    if (pcmSourceFile instanceof OPFSFile) {
      return {
        kind: "opfs",
        file: pcmSourceFile.file,
        decoded: pcmSourceFile.decoded,
      };
    }
    throw new Error("Unsupported source file type");
  },
};
