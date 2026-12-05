"use client";

import { useEffect, useState } from "react";

export interface JobState {
  id: string;
  kind: string;
  phase: "wachtrij" | "zoeken" | "scannen" | "klaar" | "fout";
  total: number;
  done: number;
  failed: number;
  skipped: number;
  message: string | null;
  log: string[] | null;
}

/** Volgt de voortgang van een zoek- of scanopdracht door elke 1,5 s te pollen. */
export function useJob(jobId: string | null, onFinish?: (job: JobState) => void) {
  const [job, setJob] = useState<JobState | null>(null);
  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    const tick = async () => {
      const res = await fetch(`/api/lead-scorer/jobs/${jobId}`, { cache: "no-store" }).catch(() => null);
      if (stop) return;
      if (res?.ok) {
        const j = (await res.json()) as JobState;
        setJob(j);
        if (j.phase === "klaar" || j.phase === "fout") {
          onFinish?.(j);
          return;
        }
      }
      setTimeout(tick, 1500);
    };
    tick();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);
  return job;
}
