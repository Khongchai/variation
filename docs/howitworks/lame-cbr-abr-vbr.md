# LAME: CBR, ABR and VBR — what they do, in spirit

Purpose of this doc: enough understanding of each MP3 mode and its knobs to decide what belongs in an A/B listening tool. Not a codec internals reference.

---

## The one idea underneath all three

An MP3 encoder has two dials it can turn for every ~26 ms chunk of audio: **how many bits to spend** and **how much noise to allow**. It can't fix both. The psychoacoustic model tells it how much noise the ear would tolerate in each frequency band; the mode decides which dial is locked and which one floats.

| Mode | Locked | Floats | What that means for the listener |
|---|---|---|---|
| **CBR** | bits per frame | noise | Quality dips on hard passages (transients, dense mixes), is wasted on easy ones |
| **ABR** | bits *on average* | frame size and noise, a bit of each | Hard passages borrow from easy ones; file size lands *near* the target |
| **VBR** | noise (the V level) | bits per frame | Quality is consistent; file size is whatever it takes |

Everything else in the panel is a modifier on this.

---

## CBR — constant bitrate

Every frame is the same size. The encoder has a small savings account (the **bit reservoir**, ~511 bytes ≈ one frame) that lets a hard frame borrow a little from previous easy frames, so per-frame quality isn't perfectly flat, but the file is exactly `bitrate × duration`.

- **What you'll hear:** at 128k, cymbals and dense choruses smear because the reservoir runs dry and there's nothing left to give; quiet intros sound fine because they're over-provisioned.
- **Why it exists:** streaming over fixed-rate links, hardware players, predictable file sizes.
- **A/B value:** high. It's the "old iTunes rip" sound most people know, and its failure mode is easy to point at.

## ABR — average bitrate

Same quantiser as CBR, but the target bits per frame are computed from the *requested average*, then each frame is sized to whatever it actually used. So the per-frame bitrate jumps around (32…320 from a fixed table) and the file ends up close to `target × duration` — but not exactly, because LAME never measures its running average; it just trusts the maths.

- **What you'll hear:** the same *kind* of sound as CBR at the same number, with fewer catastrophic frames because hard passages get up to 2.5× the average instead of 1.75×.
- **Why it exists:** "I want roughly this file size but don't punish the drum fills."
- **A/B value:** medium. Compared against CBR at the same bitrate it demonstrates the reservoir idea. On its own it's a middle ground that's hard to hear.

## VBR — quality-targeted (the `-V` scale)

Inverts the problem. You pick how far below the masking threshold noise must sit — that's the **V level** — and the encoder spends whatever bits that takes, frame by frame. Bitrate is an *output*.

- **What V actually is:** a dB offset on the "you can't hear noise below this line" curve. V4 = trust the model exactly. V0 = keep noise 6.8 dB below it (≈ +80 kbps). V9 = allow noise 2.8 dB above it and also throw away highs above ~7 kHz.
- **What you'll hear:** consistency. A V2 file doesn't fall apart on the chorus. Lower V mainly buys headroom you won't hear on most material; higher V (7–9) is where things get audibly hollow.
- **Why it exists:** best quality per byte for local playback. It's what the LAME devs recommend.
- **A/B value:** high, but the interesting comparison is **VBR V-level vs CBR at the *resulting* bitrate** — same file size, different distribution of bits. That comparison is your product's thesis in one screen.

**Bitrate is ignored in VBR mode.** Keep the control disabled there (the UI already does).

---

## The modifiers

| Option | What it does in spirit | Audible? | Keep? |
|---|---|---|---|
| **Bitrate** | The number, in CBR/ABR. Ignored in VBR. | Very | Yes — the primary knob |
| **VBR quality (V)** | dB of safety margin below the mask, 0–9 | Yes at the extremes | Yes — the primary VBR knob; consider showing the resulting kbps next to it (the guesser already knows) |
| **VBR min / max** | Fences on the per-frame bitrate table | Rarely — only when the fence binds | Marginal. Max is occasionally useful ("VBR but never above 192 for my player"); min almost never |
| **Channels (Joint / Stereo / Mono)** | Joint = code mid/side when channels are similar, spends bits where the difference lives. Stereo = code L/R independently. Mono = downmix | Joint vs Stereo: subtle. Mono: obvious | Yes. Mono is a clean size-vs-content demo; Joint vs Stereo is a good "can you actually hear it?" test |
| **Lowpass** | Hard ceiling on frequency content. Auto picks from bitrate (e.g. ~17 kHz at 128k) | Very, and the spectrogram shows it | Yes — it's the most visual option you have |
| **Highpass** | Removes sub-bass rumble | Barely on music, some on field recordings | Marginal. Fine as an "advanced" toggle |
| **Bit reservoir on/off** | Off = no borrowing between frames; every frame gets exactly its share. See [mp3-bit-reservoir.md](mp3-bit-reservoir.md) | Only in CBR on transients | Educational. Off + CBR 128k + a drum hit is a good demo of *why* the reservoir exists. Otherwise noise |
| **Quality (-q)** | How hard the encoder searches for a good quantisation. 0 = exhaustive, 9 = don't even look at the masking model | At q≥7 in CBR/ABR, noise shaping is *off entirely* | Decide deliberately. See below |

---

## Two things worth knowing before you finalise the panel

**1. Our default `quality: 7` turns off noise shaping.** At -q 7 and above, the CBR/ABR encoder finds the finest step size that fits the bit budget and stops — it never checks the result against the masking model. LAME's own default is -q 3. If 7 was chosen for preview latency, that's a real trade: the "MP3 sound" people A/B against will be slightly worse than a real LAME rip at the same settings. Two options: default to 3 and accept slower worker startup, or keep 7 for live preview and use 3 for export and the size guess. The hint "does not change file size" is only true for CBR; in VBR the search depth changes what gets found.

**2. The reservoir is why "bitrate" and "quality" aren't the same axis.** A CBR 128k file and a VBR file that averaged 128k have the same size but distribute bits completely differently. If you want the platform to teach one thing about MP3, it's this comparison, and it argues for surfacing the guesser's estimated kbps prominently on the VBR panel so users can line the two up.

---

## Suggested tiers for the UI

- **Always visible:** Mode (CBR/ABR/VBR), Bitrate *or* V-level depending on mode, Lowpass, Channels.
- **Advanced / collapsed:** VBR min/max, Highpass, Reservoir, -q.
- **Consider dropping:** VBR min. Nobody will miss it.

If a deeper reference is ever needed, the machinery lives in `codecs/lame-snap/lame/libmp3lame/` — `quantize.c` for the three mode loops, `reservoir.c` for the bit reservoir, `presets.c` for the V-level table. For a per-option trace of where every `LameOptions` field is consumed in the C, see [lame-option-sinks.md](lame-option-sinks.md).

---

## Glossary

**Noise** — the difference between the original audio and what the decoder reproduces. Not hiss or background noise from the recording: it's the error the encoder *introduces* by rounding. Every frequency component gets stored with limited precision (like rounding 3.14159 to 3.1), and the rounding error is heard as a faint, signal-shaped fuzz riding along with the music. More bits → finer rounding → less noise. Fewer bits → coarser rounding → more noise. This is the "noise" that CBR lets float, ABR partly lets float, and VBR pins down.

Noise is not a side effect of lossy compression — it *is* the compression. Bits saved ⇔ precision thrown away ⇔ noise added. Zero noise means full precision, which means no size reduction (that's lossless: FLAC gets ~50–60 % by removing redundancy, not information). So no mode "removes" noise. VBR "pins" it by holding it at a fixed distance below the masking threshold and paying whatever bits that costs; CBR holds the bits and lets the noise land where it lands. Every lossy setting has noise; the only question an A/B answers is whether the encoder kept it hidden under the music.

**"Better compression"** — less *audible* noise for the same bytes, not less noise. A codec can win three ways: packing the same numbers into fewer bits (noise-free, the smaller share); hiding the rounding error under louder content with a better model and shorter frames (the bulk of it); and not storing perceptually-irrelevant detail at all — Opus keeps only a band's energy envelope and synthesises noise-like texture on decode where the ear can't tell the difference. Measured error can be *higher* in the better-sounding codec. That gap between measured and audible is why a listening A/B is the right instrument and a raw difference meter would mislead.

**Masking threshold** — how much noise the ear will fail to notice, per frequency band, given what else is playing at that moment. A loud tone hides quiet errors near it in frequency; silence hides nothing. The psychoacoustic model computes this curve for every frame. Noise *below* the curve is, by the model's claim, inaudible; noise *above* it is an artifact. The whole game of MP3 encoding is spending bits so that the noise curve stays under the masking curve.

**Audible noise / artifact** — noise that ended up above the masking threshold. What you actually hear: smeared attacks, "underwater" or swirly highs, pre-echo, a hollow or phasey quality on cymbals and reverb tails.

**Distortion vs noise** — two characters the same rounding error can take. When the error is *correlated* with the signal (coarse steps, simple periodic input) it sounds like **distortion**: buzz, grit, added harmonics — round a sine to 1 bit and you literally get a square wave. When the error is *uncorrelated* (fine steps, complex input, or deliberate **dither** — a tiny random offset added before rounding) it sounds like **noise**: hiss. Same energy either way; the ear strongly prefers hiss, which is why dither exists and why a full mix's own complexity makes codec noise sound like fizz rather than buzz.

Frequency-domain rounding (what MP3 and Opus do) produces neither: rounding a bin changes a sinusoid's *level* or removes it, so codec artifacts are **holes** (partials vanish), **birdies/warble** (quiet partials flicker on and off frame to frame — the swirly "underwater" sound), pre-echo, and lowpass — not harmonic buzz. Time-domain rounding demonstrates what noise *is*; frequency-domain rounding demonstrates what codecs *do with it*.

**Dither** — a tiny random offset (about ± half a step) added to a signal *before* rounding it. Without it, a value like 0.3 always rounds to 0 and the error tracks the signal (buzz, and quiet detail is truncated away). With it, 0.3 rounds to 0 ~70 % of the time and to 1 ~30 %, so the *average* output is right, the error is random and signal-independent (hiss), and quiet detail survives statistically. Total noise power rises slightly; audible unpleasantness drops a lot — the cleanest demonstration that *how* noise is placed matters more than how much. Same trick as dithering a gradient in an image to remove banding. Noise-shaped dither goes further and pushes the hiss up to 15–20 kHz where hearing is weakest, which is the bridge from "dumb rounding" to a codec's masking model.

**Pre-echo** — a specific artifact: a faint smear that arrives *before* a sharp sound. The encoder works on 26 ms frames; a drum hit near the end of a frame spreads its rounding noise across the whole frame, including the silence before the hit. The reservoir and short blocks exist largely to fight this.

**V level (VBR quality)** — how far below the masking threshold the noise must sit, in dB. V4 = exactly on the model's line. V0 = 6.8 dB of extra safety margin. V9 = allowed 2.8 dB above the line. It's a noise target, not a bitrate.

**Entropy coding** — how a value can cost fewer than 32 bits. `Float32Array` is only the working format on either end; the file is a bitstream with no fixed width per value. The encoder rounds each coefficient to a small integer (this step creates the noise), then spells those integers with variable-length codes — 0 costs one bit, rarer values cost more, and the step size is stored once per band rather than per value. A band of four floats (128 bits) typically becomes a handful of bits. MP3 uses Huffman tables and stops storing once a band's coefficients are all zero; Opus uses a range coder that can spend fractional bits per symbol. The rounding is lossy; the spelling is lossless.

**Bits / bit budget** — the storage spent on one frame. In CBR the budget is fixed by the bitrate; in VBR it's whatever the noise target demands.

**Bit reservoir** — leftover space in recent frames that a harder frame can claim. Lets CBR move bits from easy passages to hard ones, within a ~511-byte limit. See [mp3-bit-reservoir.md](mp3-bit-reservoir.md).

**Frame** — the unit MP3 works in: 1152 samples, ~26 ms at 44.1 kHz. Each frame is encoded largely on its own.

**Transient** — a sudden change in the audio: drum hits, plucks, consonants. The hardest thing for MP3 to encode well, because the frame is long relative to the event.

**Lowpass** — throwing away everything above a frequency. Not noise in the sense above — it's *deliberate* removal, done because high frequencies are expensive to encode and the bits are better spent lower down. Visible as a hard ceiling on the spectrogram.
