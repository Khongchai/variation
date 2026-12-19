#!/usr/bin/env bash
# Builds both wasm codecs and copies their outputs into the variation app.
#
#   lame.wasm -> variation/public/
#   lame.js   -> variation/src/lib/mp3codec/
#   opus.wasm -> variation/public/
#   opus.js   -> variation/src/lib/opuscodec/
#   lossgen.wasm -> variation/public/
#   lossgen.js   -> variation/src/lib/lossgen/
#   opusenc.wasm -> variation/public/
#   opusenc.js   -> variation/src/lib/opusenc/
#   flac.wasm    -> variation/public/
#   flac.js      -> variation/src/lib/flaccodec/
#
# Each codec's wasm-compile.sh uses relative paths, so we run each from
# its own directory.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Building lame..."
( cd "$ROOT/codecs/lame-snap" && bash wasm-compile.sh )

echo "==> Building opus..."
( cd "$ROOT/codecs/opus" && bash wasm-compile.sh )

echo "==> Building lossgen..."
( cd "$ROOT/codecs/opus" && bash wasm-compile-lossgen.sh )

echo "==> Building libopusenc..."
( cd "$ROOT/codecs/libopusenc" && bash wasm-compile.sh )

echo "==> Building flac..."
( cd "$ROOT/codecs/flac" && bash wasm-compile.sh )

echo "==> Copying outputs..."
cp "$ROOT/codecs/lame-snap/lame.wasm" "$ROOT/variation/public/lame.wasm"
cp "$ROOT/codecs/lame-snap/lame.js"   "$ROOT/variation/src/lib/mp3codec/lame.js"
cp "$ROOT/codecs/opus/opus.wasm"      "$ROOT/variation/public/opus.wasm"
cp "$ROOT/codecs/opus/opus.js"        "$ROOT/variation/src/lib/opuscodec/opus.js"
cp "$ROOT/codecs/opus/lossgen.wasm"   "$ROOT/variation/public/lossgen.wasm"
cp "$ROOT/codecs/opus/lossgen.js"     "$ROOT/variation/src/lib/lossgen/lossgen.js"
cp "$ROOT/codecs/libopusenc/opusenc.wasm" "$ROOT/variation/public/opusenc.wasm"
cp "$ROOT/codecs/libopusenc/opusenc.js"   "$ROOT/variation/src/lib/opusenc/opusenc.js"

cp "$ROOT/codecs/flac/flac.wasm"     "$ROOT/variation/public/flac.wasm"
cp "$ROOT/codecs/flac/flac.js"       "$ROOT/variation/src/lib/flaccodec/flac.js"

echo "==> Done."
