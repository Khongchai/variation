import posthog from "posthog-js";

export type AnalyticsCodec = "mp3" | "opus" | "wav" | "flac";

export type ContactChannel = "github" | "spotify" | "medium" | "email";

export type SettingValue = string | number | boolean | null;

export type AnalyticsEvents = {
  file_loaded: {
    durationSeconds: number;
    sampleRate: number;
    channels: number;
    bytes: number;
  };
  files_added: { count: number; total: number };
  demo_picked: { name: string };
  track_switched: { total: number };
  playback_started: { codec: AnalyticsCodec };
  codec_switched: { codec: AnalyticsCodec };
  setting_changed: {
    codec: AnalyticsCodec;
    setting: string;
    value: SettingValue;
  };
  compare_held: { codec: AnalyticsCodec };
  export_started: { codec: AnalyticsCodec; files: number };
  export_finished: {
    codec: AnalyticsCodec;
    files: number;
    failures: number;
    seconds: number;
  };
  ffmpeg_opened: { codec: AnalyticsCodec };
  ffmpeg_copied: { codec: AnalyticsCodec };
  contact_clicked: { channel: ContactChannel };
};

export type AnalyticsEventName = keyof AnalyticsEvents;

export class Analytics {
  static readonly INGEST_PATH = "/ingest";
  static readonly UI_HOST = "https://us.posthog.com";

  static #live = false;

  static start(key: string | undefined, origin: string): boolean {
    if (!key || this.#live) return this.#live;
    posthog.init(key, {
      api_host: `${origin}${this.INGEST_PATH}`,
      ui_host: this.UI_HOST,
      defaults: "2026-08-30",
      cookieless_mode: "always",
      person_profiles: "never",
      autocapture: false,
      capture_pageview: true,
      capture_exceptions: true,
      disable_surveys: true,
    });
    this.#live = true;
    return true;
  }

  static isLive(): boolean {
    return this.#live;
  }

  static track<K extends AnalyticsEventName>(
    name: K,
    properties: AnalyticsEvents[K],
  ): void {
    if (!this.#live) return;
    posthog.capture(name, properties);
  }

  static settingsChanged<T extends object>(
    codec: AnalyticsCodec,
    before: T,
    after: T,
  ): void {
    for (const setting of SettingsDiff.changedKeys(before, after)) {
      this.track("setting_changed", {
        codec,
        setting,
        value: SettingsDiff.valueOf(after[setting]),
      });
    }
  }
}

export class SettingsDiff {
  static changedKeys<T extends object>(
    before: T,
    after: T,
  ): (keyof T & string)[] {
    const keys = new Set<keyof T & string>();
    for (const key of Object.keys(before) as (keyof T & string)[])
      keys.add(key);
    for (const key of Object.keys(after) as (keyof T & string)[]) keys.add(key);
    return [...keys].filter((key) => !Object.is(before[key], after[key]));
  }

  static valueOf(value: unknown): SettingValue {
    if (value === null || value === undefined) return null;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      return value;
    }
    return JSON.stringify(value);
  }
}
