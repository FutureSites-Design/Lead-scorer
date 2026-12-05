"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { JobProgress } from "@/components/JobProgress";
import { Button, Select, Tooltip } from "@/components/ui";
import { useJob } from "@/components/useJob";
import { LEAD_STATUSES, STATUS_LABELS } from "@/lib/leads/constants";

export function LeadActions({ id, status, inPipeline }: { id: string; status: string; inPipeline: boolean }) {
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const job = useJob(jobId, () => router.refresh());
  const busy = !!job && job.phase !== "klaar" && job.phase !== "fout";

  async function patch(data: Record<string, unknown>) {
    setSaving(true);
    await fetch(`/api/leads/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    setSaving(false);
    router.refresh();
  }

  async function rescan() {
    const res = await fetch(`/api/leads/${id}/opnieuw-scannen`, { method: "POST" });
    if (res.ok) setJobId((await res.json()).jobId);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {inPipeline ? (
          <Button onClick={() => patch({ inPipeline: false })} disabled={saving}>
            Uit pijplijn halen
          </Button>
        ) : (
          <Button variant="primary" onClick={() => patch({ inPipeline: true })} disabled={saving}>
            Naar CRM-pijplijn
          </Button>
        )}
        <Button onClick={rescan} disabled={busy}>
          {busy ? "Scannen..." : "Opnieuw scannen"}
        </Button>
        <Tooltip text="Komt in de volgende stap: maakt een persoonlijke prospectpagina op basis van deze redenen.">
          <Button disabled aria-disabled>
            Maak prospectpagina
          </Button>
        </Tooltip>
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">
          Status
          <Select value={status} onChange={(e) => patch({ status: e.target.value })} disabled={saving}>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {job && <JobProgress job={job} />}
    </div>
  );
}
