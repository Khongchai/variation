# Where each OpusOptions field actually lands in the C

Companion to [lame-option-sinks.md](lame-option-sinks.md). For every ctl in `variation/src/lib/opuscodec/ctls.ts`: the field it writes and the code that consumes it. Paths relative to `codecs/opus/`; line numbers from the vendored snapshot.

**The pattern — and it's the opposite of LAME.** LAME bakes options into tables at `lame_init_params` and the encode loop never reads them again. Opus has no bake step at all. Every ctl is a `case` in `opus_encoder_ctl` (`src/opus_encoder.c:2786` onward) that writes a field on the encoder state `st`, and `opus_encode_native` **re-reads those fields on every frame**, re-running its whole decision cascade each time. Two consequences:

- Almost every option can legally change mid-stream, between any two `opus_encode` calls. (Variation currently rebuilds the worker per change anyway, for uniformity with LAME — but for Opus that's optional, which is exactly the ".todo backlog: opus can change stuff mid-stream" item.)
- "Options" in Opus aren't settings so much as *inputs to a per-frame decision function*. The interesting code isn't the setters; it's the cascade.

The export path hits the same sinks: libopusenc forwards all of these requests to the underlying encoder (`codecs/libopusenc/src/opusenc.c:977–1008`), so preview and export behave identically. The one ctl libopusenc handles itself is `OPUS_SET_EXPERT_FRAME_DURATION` (it re-chunks its own buffering, `opusenc.c:1008–1019`).

---

## The per-frame decision cascade

Everything below plugs into this sequence, run at the top of `opus_encode_native` for every single frame:

```
bitrate ──► equiv_rate ──► voice_est ──► stereo decision ──► SILK/CELT mode ──► bandwidth ──► encode
 (yours)    (normalised)   (speech       (mono downmix?)     (which codec)      (freq ceiling)
                            probability)
```

The normaliser (`src/opus_encoder.c:1027`, `compute_equiv_rate`) converts your bitrate into "equivalent 20 ms / complexity-10 / VBR bitrate" so all the threshold tables can be written once:

```c
if (frame_rate > 50)  equiv -= (40*channels+20)*(frame_rate - 50);  /* small frames pay overhead   */
if (!vbr)             equiv -= equiv/12;                            /* CBR ≈ 8% penalty            */
equiv = equiv * (90+complexity)/100;                                /* complexity ≈ 10% swing      */
```

Note what this means: **frame size, CBR-ness and complexity all silently shift every threshold below.** Your knobs interact by design.

---

## `application` → `st->application`

Storage: `src/opus_encoder.c:2786`. The only near-immutable option — the setter rejects a change after the first frame (`:2796`).

Sinks:

```c
src/opus_encoder.c:219   delay compensation = 0 for RESTRICTED_LOWDELAY  (at init: shorter lookahead)
src/opus_encoder.c:1470  LOWDELAY / RESTRICTED_CELT → st->mode = MODE_CELT_ONLY   (SILK needs lookahead)
src/opus_encoder.c:1421  AUDIO: cap speech confidence at 115/127  (never fully sure it's speech)
src/opus_encoder.c:1423  VOIP with no analysis: assume voice_est = 115; otherwise default 48
src/opus_encoder.c:1503  VOIP: threshold += 8000   (bias the mode decision toward SILK)
```

So "Application" is really a *prior* on the speech-vs-music guess plus a latency contract — not a quality mode.

## `bitrateBps` → `st->user_bitrate_bps`

Storage: `:2817`, clamped to [500, 750 000 × channels]. Resolved fresh each frame:

```c
src/opus_encoder.c:733 (user_bitrate_to_bitrate):
    if (st->user_bitrate_bps == OPUS_AUTO)
        user_bitrate = 60*st->Fs/frame_size + st->Fs*st->channels;
```

For Variation's 120 ms frames at 48 kHz stereo, AUTO = 60·8.33 + 96 000 ≈ **96.5 kbps** — that's where the panel's "Auto ≈ 96 kbps" comes from, and it's frame-size dependent.

Sinks: `st->bitrate_bps` (`:1325`) feeds `equiv_rate` and therefore *every* decision in the cascade; in CBR it's converted to a fixed byte count per packet up front (`:1330–1333`); and it's the base of CELT's per-band bit allocation once encoding starts.

## `bitrateMode` → `st->use_vbr` + `st->vbr_constraint`

Storage: `:3001` (note `st->silk_mode.useCBR = 1-value` — SILK gets the flag too) and `:3042`; the constraint is forwarded into CELT's own state (`celt/celt_encoder.c:78`).

CBR sink — packet size fixed before encoding:

```c
src/opus_encoder.c:1328  if (!st->use_vbr) {
src/opus_encoder.c:1330      cbr_bytes = IMIN((bitrate_to_bits(...)+4)/8, max_data_bytes);
src/opus_encoder.c:1333      max_data_bytes = IMAX(1, cbr_bytes);   /* every packet exactly this size */
```

CVBR sink — this is Opus's version of a bit reservoir, and unlike MP3's it has a *target*:

```c
celt/celt_encoder.c:1942  if (st->constrained_vbr) {
celt/celt_encoder.c:1951      max_allowed = IMIN(IMAX(...,
                                  (vbr_rate + vbr_bound - st->vbr_reservoir) >> (BITRES+3)),
                                  nbAvailableBytes);   /* cap this frame by reservoir debt */
```

`vbr_reservoir` (`celt/celt_encoder.c:116`) tracks cumulative over/under-spend vs the target; constrained mode caps each frame so the debt stays bounded (decoder-buffer-friendly). Unconstrained VBR skips the cap entirely — the reservoir still exists but only nudges. There is no MP3-style borrowing between packets: every Opus packet is self-contained; the "reservoir" is purely the encoder's memory of its own spending.

**Opus VBR is not LAME VBR.** Every CELT frame's budget starts from the bitrate — `base_target = vbr_rate − overhead` (`celt/celt_encoder.c:2449`) — and `compute_vbr` (`:1607`) only applies bounded, percentage-scale content adjustments (activity trim, capped stereo saving, transient/tonality boosts), with a drift controller steering the mean back to target. There is no masking-threshold test anywhere in the loop: CELT distributes a fixed purse by allocation table; quality floats, bits stay put. LAME's V-mode derives bits *from* the mask with no target at all — which is why switching to mono roughly halves an MP3-VBR file but barely moves an Opus one (mono halves the cost of inaudibility, not the size of the purse).

## `complexity` → `st->silk_mode.complexity` (+ forwarded to CELT, `:2944`)

Storage: `:2936`. This is a *search-effort dial with published tiers* — much more legible than LAME's `-q`:

SILK side (`silk/control_codec.c:307`, `silk_setup_complexity`) — each tier sets pitch-search effort, noise-shaping LPC order (12 → 24), delayed-decision states (1 → 4), NLSF quantiser survivors (2 → 16):

```c
if (Complexity < 1)      { shapingLPCOrder = 12; nStatesDelayedDecision = 1; ... }
else if (Complexity < 2) { shapingLPCOrder = 14; ... }
...
```

CELT side (`celt/celt_encoder.c`) — features switch on at thresholds:

```c
:2025  complexity >= 1  → dynamic allocation analysis
:2243  complexity >= 2  → time-frequency resolution analysis
:2299  complexity >= 4  → intra-frame energy coding decision
:1462  complexity >= 5  → pitch prefilter (the "10%" in compute_equiv_rate)
:2077  complexity >= 8  → second MDCT pass for transients
```

And one sink people never expect:

```c
src/opus_encoder.c:1252  if (st->silk_mode.complexity >= 7 && ...)
                             run_analysis(...)   /* the speech/music + tonality detector */
```

**Below complexity 7 the music/speech classifier doesn't run at all** — `voice_est` falls back to the application-based constant, so Signal=Auto stops being adaptive. Our default (9) keeps it on; a UI that offers complexity < 7 should know Auto-signal quietly degrades with it.

## `maxBandwidth` → `st->max_bandwidth`

Storage: `:2862` — and it immediately also caps SILK's internal rate:

```c
:2871  NARROWBAND → silk_mode.maxInternalSampleRate = 8000;   /* MB → 12000, else 16000 */
```

Sink — a clamp applied *after* the automatic choice. The auto decision walks threshold tables (`:151–174`; e.g. music needs ≈ 12 kbps equiv for fullband, ≈ 9 k for wideband, each with a hysteresis column to prevent flapping), interpolated by `voice_est`, then:

```c
src/opus_encoder.c:1622  st->bandwidth = st->auto_bandwidth = bandwidth;   /* the free choice   */
src/opus_encoder.c:1629  if (st->bandwidth > st->max_bandwidth)
src/opus_encoder.c:1630      st->bandwidth = st->max_bandwidth;            /* your ceiling wins */
```

This is the C behind the UI hint "a cap, not a floor": at 12 kbps the auto decision has already picked NB/MB before your FB setting is even consulted.

## `signal` → `st->signal_type`

Storage: `:3069`. One sink, at the very top of the cascade:

```c
src/opus_encoder.c:1413  if (signal_type == OPUS_SIGNAL_VOICE)  voice_est = 127;
src/opus_encoder.c:1415  else if (== OPUS_SIGNAL_MUSIC)         voice_est = 0;
```

`voice_est` (a Q7 speech probability) then interpolates **three** threshold sets: mode (`:1501`), stereo (`:1443`), bandwidth (`:1601`). So Signal doesn't select anything directly — it sets the prior that tilts every rate-dependent decision. With Auto and complexity ≥ 7, the tonality analyser's measured `voice_ratio` fills this in instead (`:1419`).

## `forceChannels` → `st->force_channels`

Storage: `:2842`. Sink:

```c
src/opus_encoder.c:1428  if (st->force_channels != OPUS_AUTO && st->channels == 2)
src/opus_encoder.c:1430      st->stream_channels = st->force_channels;     /* you decided       */
src/opus_encoder.c:1443  else stereo_threshold = stereo_music_threshold    /* 17000 */
                              + ((voice_est² · (19000-17000)) >> 14);      /* voice: up to 19k  */
src/opus_encoder.c:1448      st->stream_channels = (equiv_rate > threshold) ? 2 : 1;
```

Auto = downmix to mono below ~17 kbps equiv (music) / ~19 kbps (speech), with ±1 kbps hysteresis (`:1444–1446`) and a one-frame delay when collapsing to mono so SILK can smooth the transition (`:1562–1567`).

## The mode decision (no direct knob — the thing your knobs steer)

For completeness, the switch everything above feeds (`:1490–1514`):

```c
mode_thresholds[2][2] = {           /* :180 */
    /* voice */ /* music */
    {  64000,     10000 },  /* mono   */
    {  44000,     10000 },  /* stereo */
};
threshold = mode_music + ((voice_est² · (mode_voice - mode_music)) >> 14);
if (application == VOIP) threshold += 8000;
if (prev_mode == CELT) threshold -= 4000; else if (prev_mode) threshold += 4000;   /* hysteresis */
st->mode = (equiv_rate >= threshold) ? MODE_CELT_ONLY : MODE_SILK_ONLY;
```

In this libopus, **music flips to CELT above ~10 kbps equiv** (older releases used ~16 k — docs around the web disagree because the table moved). Pure speech stays in SILK up to 64 k mono / 44 k stereo. Remember `equiv_rate` already discounted CBR (−8 %), low complexity (−10 %), and small frames, so a "12 kbps CBR" setting sits right at the music threshold with ±4 k hysteresis — which is why 12 kbps sounds robotic on music and 24 kbps doesn't.

---

## Quick reference

| ctls.ts entry | Field | Consumed at | Effect |
|---|---|---|---|
| `SET_APPLICATION` | `st->application` | :219, :1470, :1421–1426, :1503 | latency contract + speech prior + VoIP mode bias |
| `SET_BITRATE` | `st->user_bitrate_bps` | :733, :1325, :1330 | resolved per frame; feeds every threshold; fixes CBR packet size |
| `SET_VBR` | `st->use_vbr`, `silk_mode.useCBR` | :1328, compute_equiv_rate | fixed packets vs floating; −8 % equiv penalty |
| `SET_VBR_CONSTRAINT` | `celt st->constrained_vbr` | celt_encoder.c:1942 | caps per-frame spend against `vbr_reservoir` |
| `SET_COMPLEXITY` | `silk_mode.complexity` + CELT | control_codec.c:307, celt tiers, **:1252 analysis gate** | search effort; <7 disables the speech/music detector |
| `SET_MAX_BANDWIDTH` | `st->max_bandwidth`, silk internal rate | :1629 | clamp after the auto bandwidth choice |
| `SET_SIGNAL` | `st->signal_type` | :1413 → voice_est | prior tilting mode, stereo, and bandwidth thresholds |
| `SET_FORCE_CHANNELS` | `st->force_channels` | :1428–1450 | overrides the ~17–19 kbps auto mono downmix |

Two takeaways worth internalising:

1. **Opus options are couplings, not independent dials.** Bitrate, complexity, mode and frame size all flow through `equiv_rate` before any decision is made, so changing one shifts the meaning of the others. LAME's options are near-orthogonal by comparison.
2. **Everything is per-frame and live.** The rebuild-the-worker flow Variation uses is required for LAME and merely convenient for Opus; a future optimisation could apply Opus ctls to the running encoder with zero interruption — no crossfade needed for most knobs.
