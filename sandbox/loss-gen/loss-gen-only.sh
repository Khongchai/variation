#!/usr/bin/env bash
set -euo pipefail

RATE=48000
CHANNELS=2
BITRATE=96000
LOSS=30
DRED_FRAMES=100
PREFIX="sim"

SOURCES=(
  "music=./tchai.wav"
  "speech=./coronation_speech.ogg"
)

prepare_pcm() {
  local label="$1"
  local src="$2"
  local wav="$src"
  if [[ "$src" != *.wav ]]; then
    wav="${src%.*}.wav"
    ffmpeg -y -loglevel error -i "$src" "$wav"
  fi
  ffmpeg -y -loglevel error -i "$wav" -f s16le -ar "$RATE" -ac "$CHANNELS" "$label.pcm"
}

encode() {
  local label="$1"
  local mode="$2"
  local application="$3"
  shift 3
  opus_demo -e "$application" "$RATE" "$CHANNELS" "$BITRATE" "$@" "$label.pcm" "$PREFIX-$label-$mode.bit"
}

decode_bursty() {
  local name="$PREFIX-$1-$2"
  opus_demo -d "$RATE" "$CHANNELS" -sim_loss "$LOSS" "$name.bit" "$name.pcm"
  ffmpeg -y -loglevel error -f s16le -ar "$RATE" -ac "$CHANNELS" -i "$name.pcm" "$name.wav"
}

for entry in "${SOURCES[@]}"; do
  label="${entry%%=*}"
  prepare_pcm "$label" "${entry#*=}"

  encode "$label" plc  audio
  encode "$label" hint audio -loss "$LOSS"
  encode "$label" fec  voip  -loss "$LOSS" -inbandfec
  encode "$label" dred voip  -loss "$LOSS" -inbandfec -dred "$DRED_FRAMES"

  for mode in plc hint fec dred; do
    decode_bursty "$label" "$mode"
  done
done

ls -l "$PREFIX"-music-*.wav "$PREFIX"-speech-*.wav
