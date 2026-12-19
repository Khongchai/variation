# opus_demo quick start: wav in, listenable file out

## The one thing to internalize

`opus_demo` does not read or write any real file format.

- **Input** must be raw, headerless, **16-bit signed little-endian PCM** at 8/12/16/24/48 kHz.
  Feed it a `.wav` and it will happily encode the header bytes as a click.
- **Encoded output** (`.bit` here) is opus_demo's own test framing — a length + range-state
  prefix per packet. It is *not* Ogg/Opus: nothing but `opus_demo -d` can play it.
- **Decoded output** is raw PCM again, so it needs a header put back on before a normal
  player will touch it.

So every session is a sandwich: strip header → encode → decode → put header back.

## Where the binary will be 

```
~/.local/bin/opus_demo
```

which is on PATH, so `opus_demo` works from any directory.

## Build and install from scratch

Do NOT build inside `codecs/opus` itself — that tree is configured for the
emscripten/wasm build (`config.log` shows `CC=emcc`), and building there would clobber
its state. Work on a copy:

```bash
cp -R codecs/opus /tmp/opus-native
cd /tmp/opus-native
make distclean
./configure --disable-shared --enable-dred --enable-lossgen
make -j8 opus_demo
```

`--disable-shared` is what makes the binary self-contained. Without it, the executable
looks for `/usr/local/lib/libopus.0.dylib` at runtime — and this machine has an old
root-owned libopus installed there, so a dynamic build would silently run *that* code
instead of the vendored tree. Verify before installing:

```bash
otool -L opus_demo
```

> otool is apple's object-file inspector. Running it against a file shows every dynamic library the executable depends on.

Only `/usr/lib/libSystem.B.dylib` should be listed. If `libopus.0.dylib` appears, the
`--disable-shared` configure didn't take — run `make clean` and `make -j8 opus_demo`
again after re-running configure.

Then install it onto PATH:

```bash
mkdir -p ~/.local/bin
cp opus_demo ~/.local/bin/opus_demo
```

`~/.local/bin` is already on PATH in this machine's shell config; check with
`echo $PATH | tr : '\n' | grep local`. If it isn't, add
`export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc`. Confirm the install with:

```bash
cd ~ && opus_demo
```

which should print the usage text (the banner saying `libopus unknown` is correct — it is
the vendored git tree's version string, proof you are running your own build). The copied
source tree in `/tmp/opus-native` can be deleted afterwards; the installed binary is
fully self-contained. To uninstall: `rm ~/.local/bin/opus_demo`.

## The round trip

```bash
ffmpeg -i song.wav -f s16le -ar 48000 -ac 2 song.pcm

opus_demo -e audio 48000 2 96000 song.pcm song.bit

opus_demo -d 48000 2 song.bit out.pcm

ffmpeg -f s16le -ar 48000 -ac 2 -i out.pcm out.wav
```

Line by line: wav → raw PCM at 48 kHz stereo; encode at 96 kbps with the `audio`
application; decode; raw PCM → wav you can open anywhere. For a quick listen without
creating a file:

```bash
ffplay -f s16le -ar 48000 -ac 2 out.pcm
```

The `48000 2` pair on the decode line must match the encode line. There is no header to
catch a mismatch — wrong rate just plays chipmunks or molasses.

At the end of an encode or decode run opus_demo prints average/max bitrate and bitrate
standard deviation — a free VBR-behavior readout.

## Flags that map to Variation's options

Everything the app exposes through `opusEncoderCtls()` has a flag here, plus a few the
app doesn't:

| flag | meaning |
| --- | --- |
| `-cbr` / `-cvbr` | hard CBR / constrained VBR (default is unconstrained VBR) |
| `-complexity 0..10` | same ctl as the app; below 7 the music/speech analyzer turns off |
| `-bandwidth NB\|MB\|WB\|SWB\|FB` | force max bandwidth |
| `-framesize 2.5..120` | packet duration in ms; the app uses 120 |
| `-forcemono` | code stereo input as mono |
| `-max_payload <bytes>` | cap packet size |
| `-inbandfec` | enable LBRR redundancy (pair with `-loss` on the decode side) |
| `-loss <perc>` | decode side: randomly drop that % of packets and let PLC/FEC recover |
| `-dred <frames>` | deep redundancy, only in builds configured with `--enable-dred` |

Application names for `-e`: `voip`, `audio`, `restricted-lowdelay`, plus this fork's
`restricted-silk` and `restricted-celt` to pin a mode outright.

## Two experiments worth running

Hear what packet loss protection buys — encode a speech clip twice, then decode both with
30% simulated loss and compare:

```bash
opus_demo -e voip 48000 1 24000 speech.pcm plain.bit
opus_demo -e voip 48000 1 24000 -inbandfec speech.pcm fec.bit
opus_demo -d 48000 1 -loss 30 plain.bit plain-lossy.pcm
opus_demo -d 48000 1 -loss 30 -inbandfec fec.bit fec-lossy.pcm
```

# About the Options

## Loss Generation

-loss <perc>: flat random percentage of loss when passed to decoder.

-sim_loss <perc>: Uses a generative model to simulate realistic, bursty packet loss (where packets drop in clusters, typical of real Wi-Fi or mobile networks) based on the target percentage.

-lossfile <file>: Reads a custom text or trace file specifying exact packet drop patterns.

-enc_loss: Applies packet loss on the encoder side by writing empty packets into the stream.

## Loss Recovery

-inbandfec: Enables Forward Error Correction for the SILK layer. It embeds a compressed, lower-quality version of previous frames inside the current packet, allowing the decoder to recover speech if a single packet drops.

-dred <frames>: Adds Deep Redundancy, a neural-network-based feature that encodes redundant frames further back in time (in units of 10-ms frames). This is designed to survive heavy, multi-packet loss streaks.

-loss: the same flag for loss generation also affects recovery at the expense of worse quality in the same bitrate under no loss `opus_encoder_ctl(encoderWeWant, OPUS_SET_PACKET_LOSS_PERC(packet_loss_perc));`. This only applies when passed to encoder. see `opus_demo.c:905`

# Footnote

Opus demo code is super hard to read. The real concealment loop is just this

```pseudo
setup encoder, decoder, options
while not done:
    read one frame of PCM
    packet = encode(frame)
    lost = roll dice
    if lost: lost_count++, continue
    for each frame in the gap: conceal (DRED or FEC or PLC)
    decode(packet), write output
```

They need the loss_count var because everything is done in one frame. They needed the counter.

 `if (!lost && lost_count > 0)`

 This triggers it.