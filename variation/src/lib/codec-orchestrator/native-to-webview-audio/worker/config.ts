// The total memory usage of the CircularBuffer = WEB_AUDIO_BLOCK_SIZE * channelCount * chunkSize * circularBufferSizeInChunks * (bitsPerSample / 8)

export const WEB_AUDIO_BLOCK_SIZE = 128;
export const CHUNK_SIZE_IN_BLOCK = 10;

export const CHUNK_SIZE_IN_SAMPLES = CHUNK_SIZE_IN_BLOCK * WEB_AUDIO_BLOCK_SIZE;

/**
 * The size of the circular buffer that holds the audio data.
 *
 * Bumping  this number up significantly affects the memory usage of the app.
 */
export const CIRCULAR_BUFFER_SIZE_IN_CHUNKS = 10;

/**
 * Distance between the read and write pointers.
 *
 * If the distance is too small, the read pointer will catch up to the write pointer and thus
 * we should request more chunks from the main thread.
 */
export const READ_WRITE_POINTER_DISTANCE = 3 * CHUNK_SIZE_IN_BLOCK;

export const POSITION_REPORTS_PER_SECOND = 30;
