import { MPEGDecodedAudio } from "mpg123-decoder";
import { LameOptions } from "./encoder";

export type Mp3CodecWorkerRequest =
  | ({
      type: "init";
    } & LameOptions)
  | {
      type: "encode";
      channels: Float32Array[];
    }
  | {
      type: "encodeInterleavedInt16";
      interleaved: Int16Array;
    }
  | {
      type: "flushEncoder";
    }
  | {
      type: "flushEncoderGapless";
    }
  | {
      type: "encoderDelay";
    }
  | {
      type: "granules";
    }
  | {
      type: "outSampleRate";
    }
  | {
      type: "decode";
      mp3Data: Uint8Array;
    }
  | {
      type: "resetDecoder";
    }
  | {
      type: "free";
    };

export type Mp3CodecWorkerResponse =
  | {
      type: "init";
    }
  | {
      type: "encode";
      data: Uint8Array;
    }
  | {
      type: "encodeInterleavedInt16";
      data: Uint8Array;
    }
  | {
      type: "flushEncoder";
      data: Uint8Array;
    }
  | {
      type: "flushEncoderGapless";
      data: Uint8Array;
    }
  | {
      type: "encoderDelay";
      encoderDelay: number;
    }
  | {
      type: "granules";
      granules: 1 | 2;
    }
  | {
      type: "outSampleRate";
      outSampleRate: number;
    }
  | {
      type: "decode";
      decodedData: MPEGDecodedAudio;
    }
  | {
      type: "resetDecoder";
    }
  | {
      type: "free";
    };

export type Mp3CodecOperationType = Mp3CodecWorkerRequest["type"] &
  Mp3CodecWorkerResponse["type"];
