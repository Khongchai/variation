Audio end termination 

Thing that caused me to rethink the whole termination handling was that I kept hearing a short "wrap around" at the end of pieces. I came to realize that only happens to mp3 when playing live. That is because mp3 withhold a little bit of audio frames at the end until we call lame's `flush` method.

In the audio thread I put a check to guard against overplaying but I could still hear the wrap. Detailed deduction below.

This made me realize something though: the "backpressure" model for my circular buffers is just non-existent. Both buffers in audio and in main thread can just overflow and as a result, wrap. Let's say read is at 1, write is at 2, and chunk size is 5, and next run is about to overflow, we can:

- (A) return 1 sample
- (B) return 1 sample + 4 empty samples
- (C) return nothing and treat as end

I think the two circular buffers -- in audio thread and main thread -- require different handling. In audio thread, we want to pause audio consumption until next frame arrives. When buffer underruns, we should stop forwarding things by literally returning only the remaining sample (A) since further playing will request for more buffer. << audio thread not implemented yet because it is hard to know when the audio has ended for mp3. Just do it from main thread for now

For main thread, it is not responsible for real time playing. The order of playhead is always request -> write -> read. When read overtake write, it always implies end of possible read stream. Just end there and return null (C).


# Footnote


## Reflection

I found this out by first ruling out the suspects:
    - not duration, duration match
    - not circular buffer in audio thread since audio position guard already does its job.

And a refinement of the circular buffer in the audio thread's pointer model. We cached the position directly by modulo-ing the write pointer, but it was hard to debug. I moved it to only % at read time so we can see the actual chunk position before wrap.

And a re-understanding of the three-pointer circular buffer in main thread. I noticed, against a test track, we always stopped at 1105 even though that's not the end of the track, and that request pointer usually is followed closely by write pointer, but for the very last few frames before wrap, write pointer stops following read pointer, this meant the readSamples method stops emitting bytes and then the dots connected. It's the last few frames from mp3. Opus and wav bridge did not have this problem.

## Lesson

Don't guess. Do this loop

```
while (problemNotSolved) {
    testAssumption()
    understandMore({ deeper:true, broader: true })
}
```