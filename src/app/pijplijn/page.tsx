import Link from "next/link";
import { ScoreBadge } from "@/components/ui";
import { prisma } from "@/lib/db";
import { LEAD_STATUSES, STATUS_LABELS } from "@/lib/leads/constants";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const leads = await prisma.lead.findMany({ where: { inPipeline: true }, orderBy: [{ score: { sort: "desc", nulls: "last" } }] });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pijplijn</h1>
        <p className="text-sm text-slate-500">Leads die je vanuit de Lead-scorer naar de pijplijn hebt gestuurd.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {LEAD_STATUSES.map((status) => {
          const items = leads.filter((l) => l.status === status);
          return (
            <section key={status} className="rounded-lg bg-slate-100 p-3">
              <h2 className="mb-3 flex justify-between text-xs font-semibold uppercase tracking-wide text-slate-600">
                {STATUS_LABELS[status]} <span>{items.length}</span>
              </h2>
              <div className="space-y-2">
                {items.map((l) => (
                  <Link key={l.id} href={`/lead-scorer/${l.id}`} className="flex items-center gap-3 rounded-md bg-white p-3 shadow-sm hover:ring-2 hover:ring-brand-100">
                    <ScoreBadge score={l.score} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{l.companyName}</div>
                      <div className="truncate text-xs text-slate-500">{l.city}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
