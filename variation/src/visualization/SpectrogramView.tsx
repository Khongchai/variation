"use client";

import { CodecControl } from "../codec-control/codec-control";
import { Spectrogram } from "./Spectrogram";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

const FALLBACK_SAMPLE_RATE = 44_100;

export function SpectrogramView() {
  const session = useSession();
  const analyser = useReactive(session.analyser);
  const orchestrator = useReactive(session.orchestrator);
  const playing = useReactive(session.playing);
  const active = useReactive(session.active);
  const kind = useReactive(session.codec.kind);
  const mp3 = useReactive(session.codec.mp3);
  const opus = useReactive(session.codec.opus);
  const wav = useReactive(session.codec.wav);
  const flac = useReactive(session.codec.flac);
  return (
    <div className="absolute inset-0">
      <Spectrogram
        analyser={analyser}
        sampleRate={orchestrator?.sampleRate ?? FALLBACK_SAMPLE_RATE}
        playing={playing}
        cutoffHz={CodecControl.cutoffHzOf(kind, mp3, opus, wav, flac)}
        emptyLabel={active ? undefined : null}
      />
    </div>
  );
}
