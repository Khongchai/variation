const POINTS = [
  <p key="p1">
    <b>Runs in the browser.</b> Files stay on your machine.
  </p>,
  <p key="p2">Change any settings and hear the result immediately.</p>,
  <p key="p3">Supports multiple codecs.</p>,
  <p key="p4">Supports bulk export.</p>,
];

const TRACKED_QUESTIONS = [
  "How often is each button clicked?",
  "Which codec is the most popular?",
  "Is WAV export used at all?",
];

export function Pitch() {
  return (
    <section className="fl-panel w-full max-w-xl">
      <header className="fl-titlebar flex h-7 items-center px-3">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/90">
          What this does
        </span>
      </header>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-[15px] text-foreground">
          Variation is a <b>real-time audio compression</b> web app
        </p>
        <ul className="flex flex-col gap-1.5 text-[12.5px] leading-relaxed text-foreground/85">
          {POINTS.map((point, i) => (
            <li className="flex gap-2 items-center" key={i}>
              <span aria-hidden className="fl-led fl-led-orange shrink-0" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
