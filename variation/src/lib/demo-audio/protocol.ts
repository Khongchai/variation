import { WarmUpRequest } from "@/lib/worker-warm-up";

export type DownloadToStoreRequest = {
  type: "download";
  url: string;
  session: string;
  name: string;
  expectedBytes: number;
};

export type DownloaderRequest = DownloadToStoreRequest | WarmUpRequest;

export type DownloadToStoreResponse =
  | { type: "progress"; ratio: number }
  | { type: "done" }
  | { type: "warmed" }
  | { type: "failed"; message: string };
