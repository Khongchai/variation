"use client";

import { ExportHeaderButton } from "../export/ExportHeaderButton";
import { FfmpegButton } from "../export/FfmpegButton";
import { ContactLinks } from "./ContactLinks";
import { StatusDisplay } from "./StatusDisplay";

export function AppHeader() {
  return (
    <header className="fl-titlebar flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
      <span className="text-[15px] font-bold uppercase tracking-[0.12em] text-foreground">
        variation
      </span>
      <span className="h-5 w-px bg-black/50 shadow-[1px_0_0_rgba(255,255,255,0.06)] max-sm:hidden" />
      <StatusDisplay />
      <div className="ml-auto flex items-center gap-2 max-sm:contents">
        <div className="max-sm:ml-auto">
          <ContactLinks />
        </div>
        <span className="h-5 w-px bg-black/50 shadow-[1px_0_0_rgba(255,255,255,0.06)] max-sm:hidden" />
        <span aria-hidden className="basis-full sm:hidden" />
        <FfmpegButton />
        <div className="flex max-sm:flex-1 max-sm:[&>button]:w-full">
          <ExportHeaderButton />
        </div>
      </div>
    </header>
  );
}
