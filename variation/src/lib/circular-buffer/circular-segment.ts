export function* circularSegments(
  /**
   * Position in bufSize
   */
  pos: number,
  /**
   * Length of segment
   */
  length: number,
  /**
   * Buffer size
   */
  bufSize: number,
) {
  const bufferStart = pos % bufSize;
  const firstLen = Math.min(length, bufSize - bufferStart);
  yield { bufferOffset: bufferStart, dataOffset: 0, length: firstLen };
  // if segment smaller than buffer size, this won't run so only one segment is read.
  if (firstLen < length) {
    yield {
      bufferOffset: 0,
      dataOffset: firstLen,
      length: length - firstLen,
    };
  }
}
