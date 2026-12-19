import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportProgress, ImportProgressState } from ".";

const SHOW_AFTER_MS = 150;
const BEFORE_SHOW_MS = SHOW_AFTER_MS - 1;
const FIRST_BATCH_FILES = 3;
const SECOND_BATCH_FILES = 2;

function createProgressRecordingEveryState() {
  const states: (ImportProgressState | null)[] = [];
  const progress = new ImportProgress((s) => states.push(s), SHOW_AFTER_MS);
  return { progress, states, latest: () => states[states.length - 1] };
}

describe("ImportProgress", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stays hidden when a batch finishes before the show delay", () => {
    const { progress, states } = createProgressRecordingEveryState();
    const batch = progress.begin(FIRST_BATCH_FILES);
    vi.advanceTimersByTime(BEFORE_SHOW_MS);
    batch.end();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(states.every((s) => s === null)).toBe(true);
  });

  it("shows the count summed across overlapping batches and hides only when the last one ends", () => {
    const { progress, latest } = createProgressRecordingEveryState();
    const first = progress.begin(FIRST_BATCH_FILES);
    const second = progress.begin(SECOND_BATCH_FILES);
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    first.step();
    expect(latest()).toEqual({
      done: 1,
      total: FIRST_BATCH_FILES + SECOND_BATCH_FILES,
    });
    first.end();
    expect(latest()).toEqual({
      done: FIRST_BATCH_FILES,
      total: FIRST_BATCH_FILES + SECOND_BATCH_FILES,
    });
    second.end();
    expect(latest()).toBeNull();
  });

  it("counts a batch that fails halfway as finished so the indicator does not stay up", () => {
    const { progress, latest } = createProgressRecordingEveryState();
    const batch = progress.begin(FIRST_BATCH_FILES);
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    batch.step();
    batch.end();
    batch.step();
    expect(latest()).toBeNull();
    const next = progress.begin(SECOND_BATCH_FILES);
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(latest()).toEqual({ done: 0, total: SECOND_BATCH_FILES });
    next.end();
  });
});
