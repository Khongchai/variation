declare module "@/lib/pcm-source-file" {
  export { PCMSourceFile } from "@/lib/pcm-source-file/source";
}

interface ReadableStreamBYOBReaderReadOptions {
  min?: number;
}

interface ReadableStreamBYOBReader {
  read<T extends ArrayBufferView>(
    view: T,
    options?: ReadableStreamBYOBReaderReadOptions,
  ): Promise<ReadableStreamReadResult<T>>;
}
