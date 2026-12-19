set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Building lame..."
( cd "$ROOT/codecs/lame-snap" && bash wasm-compile-debug.sh )

echo "==> Building opus..."
( cd "$ROOT/codecs/opus" && bash wasm-compile-debug.sh )

echo "==> Building libopusenc..."
( cd "$ROOT/codecs/libopusenc" && bash wasm-compile-debug.sh )

echo "==> Building flac..."
( cd "$ROOT/codecs/flac" && bash wasm-compile-debug.sh )

echo "==> Copying outputs..."
cp "$ROOT/codecs/lame-snap/lame.wasm" "$ROOT/variation/public/lame.wasm"
cp "$ROOT/codecs/lame-snap/lame.js"   "$ROOT/variation/src/lib/mp3codec/lame.js"
cp "$ROOT/codecs/opus/opus.wasm"      "$ROOT/variation/public/opus.wasm"
cp "$ROOT/codecs/opus/opus.js"        "$ROOT/variation/src/lib/opuscodec/opus.js"
cp "$ROOT/codecs/libopusenc/opusenc.wasm" "$ROOT/variation/public/opusenc.wasm"
cp "$ROOT/codecs/libopusenc/opusenc.js"   "$ROOT/variation/src/lib/opusenc/opusenc.js"

cp "$ROOT/codecs/flac/flac.wasm"     "$ROOT/variation/public/flac.wasm"
cp "$ROOT/codecs/flac/flac.js"       "$ROOT/variation/src/lib/flaccodec/flac.js"

echo "==> Done."
