"use client";

import type { JobState } from "./useJob";
import { ProgressBar } from "./ui";

const PHASE: Record<JobState["phase"], string> = {
  wachtrij: "In de wachtrij",
  zoeken: "Bedrijven zoeken",
  scannen: "Websites scannen",
  klaar: "Klaar",
  fout: "Mislukt",
};

export function JobProgress({ job }: { job: JobState }) {
  const busy = job.phase !== "klaar" && job.phase !== "fout";
  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-medium">
          {busy && <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />}
          {PHASE[job.phase]}
          {job.total > 0 && (
            <span className="font-normal text-slate-500">
              {job.done} van {job.total}
            </span>
          )}
        </span>
        <span className="text-xs text-slate-500">
          {job.skipped > 0 && `${job.skipped} uit cache`}
          {job.failed > 0 && ` · ${job.failed} niet bereikbaar of fout`}
        </span>
      </div>
      <ProgressBar value={job.phase === "klaar" ? 1 : job.done} max={job.phase === "klaar" ? 1 : Math.max(job.total, 1)} />
      {job.message && <p className={`text-xs ${job.phase === "fout" ? "text-red-600" : "text-slate-500"}`}>{job.message}</p>}
    </div>
  );
}
