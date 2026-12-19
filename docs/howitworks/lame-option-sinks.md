# Where each LameOptions field actually lands in the C

For every setter called in `variation/src/lib/mp3codec/encoder.ts`: the field it writes, and the code that *consumes* it — the sink where the value changes the encoder's behaviour. Paths are relative to `codecs/lame-snap/lame/libmp3lame/`; line numbers are from the vendored snapshot.

**The pattern to know first.** Every `lame_set_*` just writes a field on `gfp` (`set_get.c`); nothing happens. `lame_init_params()` (`lame.c`) then *bakes* those into the session config `cfg` and derived state — filter tables, bitrate indices, preset values. The encode loop only ever reads the baked state. This is why the app rebuilds the whole bridge per settings change: after `lame_init_params`, the knobs are cast in concrete.

---

## `numChannels` → `gfp->num_channels`

```c
lame.c:615  cfg->channels_in = gfp->num_channels;
lame.c:618  cfg->channels_out = (gfp->mode == MONO) ? 1 : 2;
```

Sink 1 — the input transform matrix. If 2 in / 1 out, a downmix is baked into the per-sample transform applied to all incoming PCM:

```c
lame.c:1251  if (cfg->channels_in == 2 && cfg->channels_out == 1) {
lame.c:1252      m[0][0] = 0.5f * (m[0][0] + m[1][0]);   /* L' = (L+R)/2 */
```

Sink 2 — frame layout. Side info is 32 bytes stereo / 17 mono (`lame.c:964`), so mono frames have more room for audio at the same bitrate.

## `sampleRate` (in) → `gfp->samplerate_in`

Only one job: decide whether resampling is needed, and drive it.

```c
util.c:544  double resample_ratio = (double)cfg->samplerate_in / (double)cfg->samplerate_out;
util.c:687  fill_buffer_resample(gfc, ...)      /* called from fill_buffer() when ratio != 1 */
```

`fill_buffer_resample` (`util.c:538`) is a windowed-sinc resampler run on every input block before anything else sees the audio. When in == out (our case — the bridge always passes the file's rate for both) this path is skipped entirely.

## `outSampleRate` → `gfp->samplerate_out`

The consequential one. It selects the *MPEG version*, and with it the whole frame geometry:

```c
util.c:443  SmpFrqIndex(sample_freq, &version)   /* 32/44.1/48k → MPEG-1, 16/22/24k → MPEG-2, below → 2.5 */
lame.c:809  cfg->mode_gr = cfg->samplerate_out <= 24000 ? 1 : 2;   /* granules per frame */
lame.c:~930 j = cfg->samplerate_index + 3*version + ...            /* picks the scalefactor band table */
bitstream.c (calcFrameLength):
            8 * ((version + 1) * 72000 * kbps / samplerate_out + pad)   /* frame size */
```

So changing out-rate changes frame duration, the sfb edges that all masking math runs on, and bytes per frame. (LAME resamples internally if out ≠ in — that's the `fill_buffer_resample` above.)

## `bitRate` → `gfp->brate`

Three sinks.

Sink 1 — snapped to the table and turned into the fixed frame index (CBR only):

```c
lame.c:924  gfp->brate = FindNearestBitrate(gfp->brate, cfg->version, cfg->samplerate_out);
lame.c:925  gfc->ov_enc.bitrate_index = BitrateIndex(...);
```

`bitrate_index` is then read every frame by `getframebits` (`bitstream.c:71`) → `bitrate_table[version][index]` → `calcFrameLength`. That's the entire mechanism by which "bitrate" becomes bytes.

Sink 2 — the ABR target. Our encoder.ts also calls `lame_set_VBR_mean_bitrate_kbps(gfp, bitRate)`, and that lands at:

```c
lame.c:1125     cfg->vbr_avg_bitrate_kbps = gfp->VBR_mean_bitrate_kbps;
quantize.c (calc_target_bits):
                mean_bits = cfg->vbr_avg_bitrate_kbps * framesize * 1000 / samplerate_out ...
```

— the per-granule bit target ABR aims at. In CBR/VBR this value is read but changes nothing that matters.

Sink 3 — when lowpass is on Auto (0), the bitrate picks the cutoff:

```c
lame.c:728  optimum_bandwidth(&lowpass, &highpass, gfp->brate);
```

## `mode` → `gfp->mode` → `cfg->mode`

Sink 1 — channel count (`MONO` forces `channels_out = 1`, which activates the downmix above).

Sink 2 — the per-frame MS/LR decision, the actual "joint stereo" logic. The psymodel computes masking for both L/R *and* M/S; then:

```c
encoder.c:418  else if (cfg->mode == JOINT_STEREO) {
encoder.c:441      if (sum_pe_MS <= 1.00 * sum_pe_LR) {          /* M/S wouldn't cost more bits */
encoder.c:446          if (block types match across channels)
encoder.c:448              gfc->ov_enc.mode_ext = MPG_MD_MS_LR;   /* this frame is coded mid/side */
```

Per frame: if the perceptual entropy of coding mid/side is no larger than left/right, and both channels chose the same block type, the frame is coded M/S. `STEREO` mode never enters this branch — every frame is L/R.

Sink 3 — when a frame *is* M/S, bits shift from side to mid in `reduce_side` (`quantize_pvt.c`), scaled by how mono-ish the frame is (`ms_ener_ratio`, computed at `encoder.c:380`).

## `quality` → `gfp->quality`

Pure feature-flag dispatch, no numeric use. `lame_init_qval` (`lame.c:~64` region) maps the 0–9 value onto switches:

```c
case 7: cfg->noise_shaping = 0;  cfg->use_best_huffman = 0;  cfg->full_outer_loop = 0;
        if (vbr_mtrh) cfg->full_outer_loop = -1;
case 5: cfg->noise_shaping = 1;  noise_shaping_amp = 0;
case 3: cfg->noise_shaping = 1;  noise_shaping_amp = 1;  use_best_huffman = 1;
case 2: + substep_shaping = 2   (and amp modes get more search)
```

The two sinks that matter:

```c
quantize.c (outer_loop):
    if (!cfg->noise_shaping)
        return 100;          /* ← at q≥7, CBR/ABR stop after the bit-fitting binary
                                search; distortion is never compared to the mask */

vbrquantize.c (VBR_encode_frame):
    that->find = (cfg->full_outer_loop < 0) ? guess_scalefac_x34   /* q≥7: closed-form guess   */
                                            : find_scalefac_x34;   /* q≤6: binary search/band  */
```

Plus `use_best_huffman` (`takehiro.c`, tries alternative Huffman region splits — pure size win, no sound change). That's the whole story of "speed vs quality": which searches are allowed to run.

## `vbrMode` → `gfp->VBR` → `cfg->vbr`

The mode dispatch — one switch, four algorithms:

```c
encoder.c:523  case vbr_off:  CBR_iteration_loop(...)
encoder.c:526  case vbr_abr:  ABR_iteration_loop(...)
encoder.c:529  case vbr_rh:   VBR_old_iteration_loop(...)
encoder.c:533  case vbr_mtrh: VBR_new_iteration_loop(...)   /* our VbrMode.ON = 4 */
```

Also branches all over `lame_init_params`: CBR locks `bitrate_index` (lame.c:925), VBR/ABR set it to 1 and let each frame choose (lame.c:934), and the auto-lowpass tables differ per mode (lame.c:725–780).

## `vbrQuality` → `gfp->VBR_q`

Ignored except under `vbr_mtrh`/`vbr_rh`. There it selects a row (with interpolation) of the preset table:

```c
lame.c:995   apply_preset(gfp, 500 - gfp->VBR_q * 10, 0);
presets.c:105  vbr_mt_psy_switch_map[]   /* per V: masking_adj, ath_lower, lowpass, ... */
```

The headline field `masking_adj` flows to the one line that gives V its meaning:

```c
lame.c:1066    gfc->sv_qnt.mask_adjust = gfp->maskingadjust;        /* dB, e.g. −6.8 at V0 */
quantize.c (VBR_new_prepare):
               gfc->sv_qnt.masking_lower = pow(10.0, mask_adjust * 0.1);
psymodel.c:1126/1258
               thr[b] *= masking_lower;   /* the allowed-noise curve itself moves */
```

The same table row also adjusts the ATH and the default lowpass — V is a bundle, not a single number.

## `lowpassFreq` / `highpassFreq` → `cfg->lowpassfreq` / `cfg->highpassfreq`

Not implemented in the quantiser — implemented as an actual filter on the audio, before the MDCT. First normalised to band units:

```c
lame.c:~885  cfg->lowpass2 = 2. * cfg->lowpassfreq;         /* then /= samplerate_out */
lame.c:873   cfg->highpass1 = 2. * cfg->highpassfreq;
```

Then `lame_init_params_ppflt` (`lame.c:118–190`) converts the edges into a per-subband gain table for the 32-band polyphase filterbank:

```c
lame.c:190   gfc->sv_enc.amp_filter[band] = fc1 * fc2;   /* 1 = pass, 0 = kill, fractional at the edge */
```

Sink — applied to every sample block inside the MDCT stage:

```c
newmdct.c:984  if (esv->amp_filter[band] < 1e-12)  ... zero the band ...
newmdct.c:990  band1[k * 32] *= esv->amp_filter[band];
```

Resolution is one polyphase band = `samplerate/64` (≈ 689 Hz at 44.1k), which is why the cutoff you set and the edge you see on the spectrogram can differ by a few hundred Hz. `0` (Auto) means the value was pre-filled from bitrate (`optimum_bandwidth`, lame.c:728) or the V table before this machinery runs; `-1` leaves `amp_filter` all-ones.

## `vbrMinBitrate` / `vbrMaxBitrate` → index fence posts

```c
lame.c:1084  gfp->VBR_min_bitrate_kbps = FindNearestBitrate(...);
lame.c:1086  cfg->vbr_min_bitrate_index = BitrateIndex(...);      /* same for max */
```

Sinks — the frame-size search loops shown in the modes doc:

```c
quantize.c (ABR_iteration_loop):
    for (index = vbr_min_bitrate_index; index <= vbr_max_bitrate_index; index++)
        if (ResvFrameBegin(...) >= 0) break;

quantize.c (VBR_new_iteration_loop):
    i = vbr_min_bitrate_index; for (; i < vbr_max_bitrate_index; i++)
        if (used_bits <= frameBits[i]) break;
```

Max also caps the budget VBR quantises against in the first place (`VBR_new_prepare`: `maximum_framebits = frameBits[vbr_max_bitrate_index]`, and per-granule `max_bits` are rescaled to fit it) — so a tight max doesn't just clip frames after the fact, it forces the `outOfBitsStrategy` scalefactor-flattening. CBR ignores both.

## `disableReservoir` → `cfg->disable_reservoir`

Two sinks, both in `reservoir.c`:

```c
ResvFrameBegin:  if (esv->ResvMax < 0 || cfg->disable_reservoir)
                     esv->ResvMax = 0;            /* reservoir capacity forced to zero */

ResvMaxBits:     if (!cfg->disable_reservoir && ...)
                     targBits -= .1 * mean_bits;  /* the 10% skim only happens with a reservoir */
```

With `ResvMax = 0`, `extra_bits` in `ResvMaxBits` is always 0, so `on_pe`'s PE bonus has nothing to draw from: every granule gets exactly `mean_bits`. Frames become self-contained (`main_data_begin` stays 0).

---

## Quick reference

| encoder.ts setter | Baked into | Consumed by | Effect |
|---|---|---|---|
| `num_channels` | `channels_in/out`, `pcm_transform` | lame.c:1251, sideinfo lame.c:964 | downmix matrix, frame layout |
| `in_samplerate` | `resample_ratio` | util.c:538 `fill_buffer_resample` | resampling (skipped when in == out) |
| `out_samplerate` | `version`, `mode_gr`, sfb table, frame length | util.c:443, lame.c:809, bitstream.c | frame geometry, all band math |
| `brate` | `bitrate_index`, `vbr_avg_bitrate_kbps`, auto-lowpass | bitstream.c:71, quantize.c `calc_target_bits`, lame.c:728 | CBR frame size, ABR target, Auto cutoff |
| `mode` | `cfg->mode`, `channels_out` | encoder.c:418–448, `reduce_side` | per-frame MS/LR choice, side-channel bit cut |
| `quality` | `noise_shaping`, `use_best_huffman`, `full_outer_loop` | quantize.c `outer_loop`, vbrquantize.c, takehiro.c | which searches run at all |
| `VBR` | `cfg->vbr` | encoder.c:523–533 | which of the four loops encodes |
| `VBR_quality` | preset row → `mask_adjust`, ATH, lowpass | psymodel.c:1126 `thr[b] *= masking_lower` | moves the allowed-noise curve |
| `lowpassfreq`/`highpassfreq` | `amp_filter[32]` | newmdct.c:984–990 | subband gains before the MDCT |
| `VBR_min/max_bitrate_kbps` | `vbr_min/max_bitrate_index` | frame-search loops in quantize.c | fences on per-frame size |
| `VBR_mean_bitrate_kbps` | `vbr_avg_bitrate_kbps` | quantize.c `calc_target_bits` | ABR's per-granule target |
| `disable_reservoir` | `cfg->disable_reservoir` | reservoir.c `ResvFrameBegin`/`ResvMaxBits` | ResvMax = 0, no borrowing |

One consequence worth internalising: **nothing in the encode loop reads `gfp`.** Every option is compiled into tables and indices at `lame_init_params` time — filter gains, bitrate indices, preset dB values, feature flags. The runtime cost of an option is therefore paid once at init; per-frame, the "options" are just numbers being looked up. That's also why mid-stream settings changes are impossible and Variation's rebuild-the-bridge design is the only correct one.
