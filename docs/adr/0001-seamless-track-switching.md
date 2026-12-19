File changing should be as smooth as anything else:

My initial plan was to switch pcmReader along with the codec bridge.

```ts
class AudioCodecPipeline {
 public async changeCodecBridgeGradual(
    newBridge: CodecWorkerBridgeBase<unknown>,
    pcmReader: PcmReader
  ) {
    // ...
  }
}
```

However, the audioContext we use to spawn worklet node is tied to the pcm reader since we require the same sample rate. If someone were to pass multiple audio files of varying sample rate, we will hit a browser limit (research again what the limit is, I forgot).

Instead of `File`, we will have `File[]` to switch over. Programmatically, the switching can be done like so:

```ts
class TrackSwitcher {
  // orchestrate A/B to another file.
  // while switching, do not allow settings change. Reject them.
  public async switchCodec(from: CodecOrchestrator, to: CodecOrchestrator) {
    to.volume = 0;

    const steps = 100;
    // obtained from gainNode. Not used yet.
    let currentVolume = from.getVolume(); 
    const increment = currentVolume / steps;
    return new Promise((resolve) => {
      const schedule = setTimeout(() => {
        if (currentVolume <= 0) {
          resolve();
        } else {
          currentVolume -= increment;
          schedule();
        }
      }, 100);
    });

    await from.pause();
    await from.dispose();
  }
}
```

# Flow

The add file button needs a change.

When there are no files selected, it shows "Choose Files", otherwise "Manage Files".

When the thing is opened, show a separate popup. It should list out all selected files. When there are none, just say "Drop or select files here". There should be "Add FIles" button at the bottom of the dialog too.

After this step, we will receive File[] from javascript. The UI can render as a nice list. When the user picks a file, just close the dialog and 

```ts
// This would be held by useRef in the main page.
let currentOrchestrator: CodecOrchestrator | null = null;

// this lives in the dialog.
function chooseFile(file: File) {
  // existing code
   const newOrchestrator = await CodecOrchestrator.create(file, codec, (node) => {
      const tap = node.context.createAnalyser();
      tap.fftSize = 4096;
      tap.smoothingTimeConstant = 0.5;
      node.connect(tap);
      setAnalyser(tap);
      return tap;
    });
  if (!currentOrchestrator || !orchestrator.player.isPlaying()) {
      return {newOrchestrator, file};
  } 

  await (new TrackSwitcher()).switch(currentOrchestrator, newOrchestrator);

  currentOrchestrator = newOrchestrator;

  return {newOrchestrator, file}

}
```

# Affect

Spectogram -- nothing. It will render the new thing as they come.

Waveform -- it will just rerender.

# Footnote

User can keep dropping files into dialog to add more stuff. 

We need to get rid of the old audio context too once cross fade is done.