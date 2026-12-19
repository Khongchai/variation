import type { ConvertRequest, ConvertResponse, SinkKind } from "./worker";

type Measurement = {
  file: string;
  bytes: number;
  sink: SinkKind;
  rep: number;
  endToEndMs: number;
  convertMs: number;
  frames: number;
  channels: number;
  sampleRate: number;
  wavBytes: number;
  dataHash: string;
};

async function convertInFreshWorker(file: File, sink: SinkKind) {
  const started = performance.now();
  const worker = new Worker("./worker.js", { type: "module" });
  try {
    const response = await new Promise<ConvertResponse>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<ConvertResponse>) =>
        resolve(event.data);
      worker.onerror = (event) => reject(new Error(event.message));
      worker.postMessage({ file, sink } satisfies ConvertRequest);
    });
    if (response.type === "failed") throw new Error(response.message);
    return { ...response, endToEndMs: performance.now() - started };
  } finally {
    worker.terminate();
  }
}

async function run({ reps, sinks }: { reps: number; sinks: SinkKind[] }) {
  const input = document.querySelector<HTMLInputElement>("#files");
  const files = [...(input?.files ?? [])];
  const out: Measurement[] = [];
  for (const file of files) {
    for (const sink of sinks) {
      if (sink === "hash") {
        const result = await convertInFreshWorker(file, sink);
        out.push({ file: file.name, bytes: file.size, sink, rep: 0, ...result });
        continue;
      }
      await convertInFreshWorker(file, sink);
      for (let rep = 0; rep < reps; rep++) {
        const result = await convertInFreshWorker(file, sink);
        out.push({ file: file.name, bytes: file.size, sink, rep, ...result });
      }
    }
  }
  return out;
}

Object.assign(window, {
  bench: {
    run,
    probe: () => ({
      userAgent: navigator.userAgent,
      cores: navigator.hardwareConcurrency,
    }),
  },
});
