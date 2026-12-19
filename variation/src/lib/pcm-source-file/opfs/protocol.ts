import { WarmUpRequest } from "@/lib/worker-warm-up";
import { DecodedAudioKey } from "./store/decoded-audio-store";

export type DecodeToStoreRequest = {
  type: "decode";
  file: File;
  key: DecodedAudioKey;
};

export type ConverterRequest = DecodeToStoreRequest | WarmUpRequest;

export type DecodeToStoreResponse =
  | { type: "progress"; ratio: number }
  | { type: "done" }
  | { type: "warmed" }
  | { type: "failed"; message: string };
