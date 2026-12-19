import { OpusConstants } from "./constants";
import { OpusOptions } from "./types";

export function opusEncoderCtls(
  options: OpusOptions,
): Array<[request: number, value: number]> {
  return [
    [OpusConstants.OPUS_SET_APPLICATION_REQUEST, options.application],
    [OpusConstants.OPUS_SET_BITRATE_REQUEST, options.bitrateBps],
    [OpusConstants.OPUS_SET_VBR_REQUEST, options.bitrateMode === "cbr" ? 0 : 1],
    [
      OpusConstants.OPUS_SET_VBR_CONSTRAINT_REQUEST,
      options.bitrateMode === "cvbr" ? 1 : 0,
    ],
    [OpusConstants.OPUS_SET_COMPLEXITY_REQUEST, options.complexity],
    [OpusConstants.OPUS_SET_MAX_BANDWIDTH_REQUEST, options.maxBandwidth],
    [OpusConstants.OPUS_SET_SIGNAL_REQUEST, options.signal],
    [OpusConstants.OPUS_SET_FORCE_CHANNELS_REQUEST, options.forceChannels],
    [
      OpusConstants.OPUS_SET_PACKET_LOSS_PERC_REQUEST,
      options.loss.recovery.expectedLossPercent,
    ],
    [
      OpusConstants.OPUS_SET_INBAND_FEC_REQUEST,
      options.loss.recovery.recoveryMode === "FEC" ? 1 : 0,
    ],
  ];
}
