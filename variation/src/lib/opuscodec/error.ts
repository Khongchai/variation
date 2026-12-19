import { CPointer } from "../types";

/**
 * Error codes returned by encode/decode functions, and written to the `error`
 * out-pointer passed to the `*_create` functions. Values >= 0 from encode/decode
 * are success (a byte/sample count); negative values are one of these.
 */
export enum OPUS_ERROR {
  /** No error. @hideinitializer */
  OPUS_OK = 0,
  /** One or more invalid/out of range arguments. @hideinitializer */
  OPUS_BAD_ARG = -1,
  /** Not enough bytes allocated in the buffer. @hideinitializer */
  OPUS_BUFFER_TOO_SMALL = -2,
  /** An internal error was detected. @hideinitializer */
  OPUS_INTERNAL_ERROR = -3,
  /** The compressed data passed is corrupted. @hideinitializer */
  OPUS_INVALID_PACKET = -4,
  /** Invalid/unsupported request number. @hideinitializer */
  OPUS_UNIMPLEMENTED = -5,
  /** An encoder or decoder structure is invalid or already freed. @hideinitializer */
  OPUS_INVALID_STATE = -6,
  /** Memory allocation has failed. @hideinitializer */
  OPUS_ALLOC_FAIL = -7,
}

/**
 * 
    Original definition:

    ```c
    const char *opus_strerror(int error)
    {
    static const char * const error_strings[8] = {
        "success",
        "invalid argument",
        "buffer too small",
        "internal error",
        "corrupted stream",
        "request not implemented",
        "invalid state",
        "memory allocation failed"
    };
    if (error > 0 || error < -7)
        return "unknown error";
    else
        return error_strings[-error];
    }
    ```
 */
export function opusStrError(error: CPointer) {
  const errorStrings = [
    "success",
    "invalid argument",
    "buffer too small",
    "internal error",
    "corrupted stream",
    "request not implemented",
    "invalid state",
    "memory allocation failed",
  ];
  if (error > 0 || error < -7) {
    return "unknown error";
  }
  return errorStrings[-error];
}
