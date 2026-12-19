import { OpusConstants } from "../opuscodec/constants";
import { opusEncoderCtls } from "../opuscodec/ctls";
import { opusFramesizeFromMs } from "../opuscodec/types";
import { CNULL, CPointer } from "../types";
import {
  OPE_ERROR,
  OpusEncError,
  OpusEncModule,
  OpusEncOptions,
} from "./types";

export class OggOpusFileEncoder {
  readonly #module: OpusEncModule;
  readonly #opt: OpusEncOptions;
  readonly #enc: CPointer;
  readonly #comments: CPointer;
  readonly #pagePtrCell: CPointer;
  readonly #pageLenCell: CPointer;

  #inputPtr: CPointer = 0;
  #inputCapacityBytes = 0;
  #finished = false;

  /**
   * @throws {OpusEncError}
   */
  public constructor(module: OpusEncModule, opt: OpusEncOptions) {
    this.#module = module;
    this.#opt = opt;
    if (this.#opt.numChannels !== 1 && this.#opt.numChannels !== 2) {
      throw new Error(`Invalid num channels: ${this.#opt.numChannels}`);
    }

    // comments stuff
    this.#comments = this.#module._ope_comments_create();
    const comments = {
      ENCODER: "variation",
      ...this.#opt.comments,
    };
    for (const [tag, val] of Object.entries(comments)) {
      const tagPtr = tag ? this.#mallocCString(tag) : CNULL;
      const valPtr = val ? this.#mallocCString(val) : CNULL;
      let err: CPointer;
      try {
        err = this.#module._ope_comments_add(this.#comments, tagPtr, valPtr);
      } finally {
        this.#module._free(tagPtr);
        this.#module._free(valPtr);
      }
      if (err !== OPE_ERROR.OPE_OK) {
        this.#module._ope_comments_destroy(this.#comments);
        throw this.#error(`Failed to add comment ${tag}`, err);
      }
    }

    {
      const errPtr = this.#module._malloc(4);
      // family 0: mono/stereo, the only channel mapping we ever produce.
      this.#enc = this.#module._ope_encoder_create_pull(
        this.#comments,
        this.#opt.sampleRate,
        this.#opt.numChannels,
        0,
        errPtr,
      );
      const err = this.#module.HEAP32[errPtr >> 2];
      this.#module._free(errPtr);
      if (!this.#enc || err !== OPE_ERROR.OPE_OK) {
        this.#module._ope_comments_destroy(this.#comments);
        throw this.#error("Failed to create an encoder", err);
      }
    }

    for (const [request, value] of opusEncoderCtls(this.#opt)) {
      this.#ctlSet(request, value);
    }
    // libopusenc defaults to 20ms packets; the real-time preview encodes
    // FRAME_DURATION_MS frames. Frame duration changes rate-control
    // granularity (bits pool within a packet), so export must match preview
    // or the exported file won't sound like what was auditioned. libopusenc
    // updates its internal chunking when this request goes through its ctl.
    this.#ctlSet(
      OpusConstants.OPUS_SET_EXPERT_FRAME_DURATION_REQUEST,
      opusFramesizeFromMs(this.#opt.frameMs),
    );

    this.#pagePtrCell = this.#module._malloc(4);
    this.#pageLenCell = this.#module._malloc(4);
  }

  /**
   * Push samples in, get whatever Ogg pages are ready back — possibly zero
   * bytes while libopusenc is still buffering.
   *
   * @param channels non-interleaved, one Float32Array per channel, any length.
   * @throws {OpusEncError}
   *
   * If channels length is variable and new lenght larger than previous, `ensureInputCapacity` will be called many times to enlarge the buffer.
   * if caller always send same size, ez performance win
   */
  public encode(channels: Float32Array[]): Uint8Array {
    if (this.#finished) {
      throw new Error("encode() called after finish()");
    }
    if (channels.length !== this.#opt.numChannels) {
      throw new Error("Channel count not matching option");
    }
    if (channels.some((x) => x.length !== channels[0].length)) {
      const errorMessage = `Invalid argument: channels don't have the same length: ${channels.map((x) => x.length).join(", ")}`;
      throw new Error(errorMessage);
    }

    const samplesPerChannel = channels[0].length;
    if (samplesPerChannel === 0) {
      return new Uint8Array();
    }

    // interleave data
    const interleavedLength = samplesPerChannel * channels.length;
    this.#ensureInputCapacity(
      interleavedLength * Float32Array.BYTES_PER_ELEMENT,
    );
    const wasmInputBuffer = new Float32Array(
      this.#module.HEAPF32.buffer,
      this.#inputPtr,
      interleavedLength,
    );
    let pos = 0;
    for (let sample = 0; sample < samplesPerChannel; sample++) {
      for (let chan = 0; chan < channels.length; chan++) {
        wasmInputBuffer[pos++] = channels[chan][sample];
      }
    }

    const err = this.#module._ope_encoder_write_float(
      this.#enc,
      this.#inputPtr,
      samplesPerChannel,
    );
    if (err !== OPE_ERROR.OPE_OK) {
      throw this.#error("Opus encoding failed", err);
    }

    const pulled = this.#pullPages(false);
    return pulled;
  }

  public finish(): Uint8Array {
    if (this.#finished) {
      throw new Error("finish() called twice");
    }
    this.#finished = true;

    const err = this.#module._ope_encoder_drain(this.#enc);
    if (err !== OPE_ERROR.OPE_OK) {
      throw this.#error("Failed to drain the encoder", err);
    }

    const pulled = this.#pullPages(true);
    return pulled;
  }

  public free() {
    if (this.#inputPtr) {
      this.#module._free(this.#inputPtr);
    }
    this.#module._free(this.#pagePtrCell);
    this.#module._free(this.#pageLenCell);
    this.#module._ope_encoder_destroy(this.#enc);
    this.#module._ope_comments_destroy(this.#comments);
  }

  #pullPages(flush: boolean): Uint8Array {
    const pages: Uint8Array[] = [];
    let totalLength = 0;
    while (true) {
      const hasMore = Boolean(
        this.#module._ope_encoder_get_page(
          this.#enc,
          this.#pagePtrCell,
          this.#pageLenCell,
          flush ? 1 : 0,
        ),
      );
      if (!hasMore) break;
      const pagePtr = this.#module.HEAP32[this.#pagePtrCell >> 2];
      const pageLength = this.#module.HEAP32[this.#pageLenCell >> 2];
      pages.push(
        new Uint8Array(this.#module.HEAPU8.buffer, pagePtr, pageLength).slice(),
      );
      totalLength += pageLength;
    }

    const out = new Uint8Array(totalLength);
    let offset = 0;
    for (const page of pages) {
      out.set(page, offset);
      offset += page.length;
    }
    return out;
  }

  #ensureInputCapacity(bytes: number) {
    if (this.#inputCapacityBytes >= bytes) return;
    if (this.#inputPtr) {
      this.#module._free(this.#inputPtr);
    }
    this.#inputPtr = this.#module._malloc(bytes);
    this.#inputCapacityBytes = bytes;
  }

  #ctlSet(request: number, value: number) {
    const err = this.#module._variation_ope_encoder_ctl_set_int(
      this.#enc,
      request,
      value,
    );
    if (err !== OPE_ERROR.OPE_OK) {
      throw this.#error(`ctl set ${request} = ${value} failed`, err);
    }
  }

  /** NUL-terminated UTF-8 copy of `str` on the wasm heap. Caller frees. */
  #mallocCString(str: string): CPointer {
    const bytes = new TextEncoder().encode(str);
    const ptr = this.#module._malloc(bytes.length + 1);
    this.#module.HEAPU8.set(bytes, ptr);
    this.#module.HEAPU8[ptr + bytes.length] = 0; // null-terminated
    return ptr;
  }

  #error(what: string, code: number): OpusEncError {
    const ptr = this.#module._ope_strerror(code);
    const heap = this.#module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0) end++;
    const strerror = new TextDecoder().decode(heap.subarray(ptr, end));
    return new OpusEncError(what, code, strerror);
  }
}
