export type ImportProgressState = { done: number; total: number };

export type ImportBatch = {
  step: () => void;
  end: () => void;
};

export class ImportProgress {
  readonly #onChange: (state: ImportProgressState | null) => void;
  readonly #showAfterMs: number;
  #done = 0;
  #total = 0;
  #visible = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  public constructor(
    onChange: (state: ImportProgressState | null) => void,
    showAfterMs: number,
  ) {
    this.#onChange = onChange;
    this.#showAfterMs = showAfterMs;
  }

  public begin(count: number): ImportBatch {
    this.#total += count;
    let remaining = count;
    if (!this.#visible && this.#timer === undefined) {
      this.#timer = setTimeout(() => {
        this.#timer = undefined;
        this.#visible = true;
        this.#emit();
      }, this.#showAfterMs);
    }
    this.#emit();
    return {
      step: () => {
        if (remaining === 0) return;
        remaining--;
        this.#advance(1);
      },
      end: () => {
        const rest = remaining;
        remaining = 0;
        this.#advance(rest);
      },
    };
  }

  public dispose() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #advance(count: number) {
    this.#done += count;
    if (this.#done >= this.#total) {
      this.#done = 0;
      this.#total = 0;
      this.#visible = false;
      this.dispose();
    }
    this.#emit();
  }

  #emit() {
    this.#onChange(
      this.#visible ? { done: this.#done, total: this.#total } : null,
    );
  }
}
