# MP3's bit reservoir — what "borrowing" means

Companion to [lame-cbr-abr-vbr.md](lame-cbr-abr-vbr.md). Same purpose: enough to decide whether the "Reservoir" toggle earns a place in the UI, and how to demo it.

---

## The problem it solves

MP3 chops audio into frames of 1152 samples (~26 ms at 44.1 kHz). In CBR every frame gets the **same number of bytes** — say 418 at 128 kbps. But audio isn't equally hard every 26 ms:

- a sustained pad chord needs maybe 250 bytes to encode transparently — the rest would be wasted
- a snare hit with cymbals needs 600 — and there's only 418

Without any flexibility, the easy frame pads out with garbage and the hard frame gets audibly worse. Borrowing lets the easy frame's leftover space be **used by the hard frame that comes after it**.

---

## How it works, in one picture

An MP3 frame is a header plus a chunk of audio data. The trick: the audio data for frame N **does not have to start right after frame N's header**. Each header contains a small pointer (`main_data_begin`) saying "my audio data actually starts *this many bytes back*, inside the previous frames."

```
                 frame 1 (easy)          frame 2 (easy)          frame 3 (hard)
              ┌────┬───────────░░░░░┐ ┌────┬────────░░░░░░░░┐ ┌────┬──────────────┐
              │hdr │ data 1    free │ │hdr │ data 2   free  │ │hdr │  data 3 ...  │
              └────┴───────────░░░░░┘ └────┴────────░░░░░░░░┘ └────┴──────────────┘
                                                        ▲
   frame 3's pointer says "start here" ─────────────────┘
   so data 3 = [leftover of frame 2] + [all of frame 3's own space]
```

Every frame is still exactly 418 bytes on disk — CBR is preserved. What changed is *whose audio* lives in those bytes. The `░░░░` space that frames 1 and 2 didn't need is the **reservoir**. It's not a separate buffer anywhere; it's literally unused tail bytes of recent frames, waiting to be claimed.

"Borrowing" is therefore always **from the past, never the future**. A hard frame can use space left behind by frames already written. It can't reach forward.

---

## The rules (the parts that matter)

**It's small.** The pointer is 9 bits, so the reservoir maxes out at **511 bytes**. At 128 kbps that's about 1.2 frames' worth; at 320 kbps it's under half a frame. This is why the reservoir matters a lot at low bitrates and barely at all at high ones.

**It fills slowly, drains fast.** LAME skims roughly 10 % off every frame's budget to keep the reservoir topped up, and lets a frame that wants more take up to 60 % of whatever's stored. So a single hard frame is fine. A *run* of hard frames — a drum fill, a dense chorus onset — empties it in two or three frames, after which every frame is back to its plain allowance until things calm down.

**The decoder must have the earlier frames.** Since frame 3's data physically lives partly in frame 2, you can't decode frame 3 alone. Consequences:

- Cutting an MP3 at an arbitrary frame boundary glitches the first frame after the cut.
- Streaming that joins mid-stream has to swallow a frame or two before it can produce audio.
- In Variation's pipeline, a seek re-creates the encoder, so the first frame after a seek starts with an empty reservoir. That's a tiny quality dip nobody hears, but it's why "frames are not independent" is a real property, not trivia.

---

## What it means per mode

| Mode | Role of the reservoir |
|---|---|
| **CBR** | The *only* source of flexibility. Without it, every frame is an island and transients suffer. |
| **ABR** | Helps smooth, but the frame size can also grow, so it matters less. |
| **VBR** | Frames already size themselves to the content; the reservoir is a minor smoothing detail. |

Turning it off (`disableReservoir`) forces every frame to hold exactly its own audio. Gains: frames become independent — gapless splicing, clean cuts, resilient streaming. Cost: in CBR at 96–128 kbps, attacks get smeared and you may hear **pre-echo** (a faint "shh" *before* a sharp hit, because noise from the hit spreads across the whole 26 ms frame and there weren't enough bits to keep it contained).

---

## Is it worth a control in an A/B tool?

**As a primary knob: no.** Nobody chooses a reservoir setting when ripping music; it's on by default everywhere and only off for niche streaming use.

**As a demo: yes, it's one of the best.** It isolates a single concept with a clean before/after:

1. CBR 128 kbps, something percussive (drums, plucked guitar, piano attacks).
2. Toggle reservoir off. Listen to the attacks — hold `C` to compare against the original.
3. Toggle it back on. The smearing recedes.
4. Now switch to CBR 320. Toggle again. Nothing changes — the reservoir is too small to matter and the frames are big enough anyway.

That four-step recipe teaches "why does low-bitrate MP3 sound bad on drums specifically" better than any paragraph.

**Recommendation:** keep it, but under an *Advanced* fold, with a one-line hint like "Off = every frame stands alone. Hear the difference on drums at 128k." Don't show it for VBR/ABR; it does nothing a listener can find there.
