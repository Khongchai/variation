Mp3 can't be outputed from worklet node directly. What we can do instead is to read the chunks from a shared array buffer passed to it.

The audio processing workflow is going to be a work between 3 components, the main thread, a decoder worker, and the audio thread.

# Data Flow

Main thread sends file to audio codec worker.

Main thread initializes audio worklet node along with the first few audio chunks it received from the codec worker thread.

Upon audio playback, the worklet node reports to main thread on every audio tick where it is.

The audio thread will send "request:more" when it needs more chunk.

Upon receiving request:more, main thread make a request to codec worker of where the audio thread needs the data and the data is returned.

## Edge Cases

### Seeking

When seeking, the worklet node must pause the entire audio playback until it receives the next chunk. Must also reset its internal buffer.

### Settings Change (not handled yet)

When the settings changes, we could be in the middle of playing back chunk 5 given chunks 0 to 9 (10 chunks) in the audio worklet thread.

Naive way would be to tell the codec worker to update the settings. The next request:more chunk will receive chunk with new settings automatically. The problem is that if the chunk is huge, the delay is going to be quite big before the settings take effect.

Not sure yet about better way of handling this.




