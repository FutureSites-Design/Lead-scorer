import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, ScoreBadge } from "@/components/ui";
import { prisma } from "@/lib/db";
import { PLATFORM_LABELS, SCAN_STATUS_LABELS, SOURCE_LABELS, type Platform } from "@/lib/leads/constants";
import { explainReasons } from "@/lib/leads/query";
import type { ScanResult } from "@/lib/leadscorer/scan/types";
import { formatSeconds } from "@/lib/leadscorer/scoring";
import { LeadActions } from "./LeadActions";

export const dynamic = "force-dynamic";

const yesNo = (v: boolean | null | undefined) =>
  v == null ? <span className="text-slate-400">onbekend</span> : v ? <Badge tone="green">ja</Badge> : <Badge tone="red">nee</Badge>;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id } });
  if (!lead) notFound();
  const reasons = explainReasons(lead.reasons).sort((a, b) => b.points - a.points);
  const scan = lead.scanData as unknown as (ScanResult & { socialLink?: string }) | null;
  const h = scan?.html;
  const psi = scan?.pagespeed;

  return (
    <div className="space-y-6">
      <Link href="/lead-scorer" className="text-sm text-slate-500 hover:text-slate-800">
        ← Terug naar Lead-scorer
      </Link>

      <div className="flex items-start gap-5">
        <ScoreBadge score={lead.score} large />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{lead.companyName}</h1>
          <p className="text-sm text-slate-500">
            {[lead.industry, lead.city, lead.phone].filter(Boolean).join(" · ")}
            {lead.website && (
              <>
                {" · "}
                <a href={lead.website} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
                  {lead.domain}
                </a>
              </>
            )}
            {lead.noWebsite && (
              <>
                {" · "}
                <Badge tone="green">geen website</Badge>
              </>
            )}
          </p>
        </div>
      </div>

      <Card>
        <LeadActions id={lead.id} status={lead.status} inPipeline={lead.inPipeline} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card title="Waarom deze score?">
          {reasons.length === 0 ? (
            <p className="text-sm text-slate-500">
              {lead.scanStatus === "niet_gescand"
                ? "Deze lead is nog niet gescand."
                : lead.score == null
                  ? `Geen score: ${scan?.error ?? SCAN_STATUS_LABELS[lead.scanStatus]}.`
                  : "Geen verbeterpunten gevonden. Deze site is al goed op orde."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {reasons.map((r) => (
                <li key={r.code} className="flex gap-4 py-3">
                  <span className={`w-12 shrink-0 text-right font-semibold tabular-nums ${r.points < 0 ? "text-slate-500" : "text-brand-700"}`}>
                    {r.points > 0 ? `+${r.points}` : r.points}
                  </span>
                  <div>
                    <div className="font-medium">
                      {r.label}
                      {r.detail && <span className="ml-2 font-normal text-slate-500">({r.detail})</span>}
                    </div>
                    <p className="text-sm text-slate-600">{r.uitleg}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Scan">
            <dl className="divide-y divide-slate-100">
              <Row label="Status">{SCAN_STATUS_LABELS[lead.scanStatus] ?? lead.scanStatus}</Row>
              {scan?.error && <Row label="Melding">{scan.error}</Row>}
              <Row label="Gescand op">{lead.scannedAt ? lead.scannedAt.toLocaleString("nl-NL") : "nog niet"}</Row>
              <Row label="Platform">
                {lead.platform ? PLATFORM_LABELS[lead.platform as Platform] ?? lead.platform : "onbekend"}
                {scan?.platform?.evidence?.length ? <div className="text-xs text-slate-500">{scan.platform.evidence[0]}</div> : null}
              </Row>
              <Row label="Bron">{SOURCE_LABELS[lead.source] ?? lead.source}</Row>
              {scan?.socialLink && (
                <Row label="Alleen gevonden">
                  <a href={scan.socialLink} className="text-brand-700 hover:underline" target="_blank" rel="noopener noreferrer">
                    sociale media
                  </a>
                </Row>
              )}
            </dl>
          </Card>

          {psi !== undefined && (
            <Card title="PageSpeed (mobiel)">
              {psi ? (
                <dl className="divide-y divide-slate-100">
                  <Row label="Prestatiescore">{psi.performance ?? "–"}/100</Row>
                  <Row label="LCP">{psi.lcpMs != null ? formatSeconds(psi.lcpMs) : "–"}</Row>
                  <Row label="CLS">{psi.cls != null ? psi.cls.toLocaleString("nl-NL") : "–"}</Row>
                  <Row label="SEO">{psi.seo ?? "–"}/100</Row>
                  <Row label="Toegankelijkheid">{psi.accessibility ?? "–"}/100</Row>
                </dl>
              ) : (
                <p className="text-sm text-slate-500">Niet beschikbaar{scan?.pagespeedError ? `: ${scan.pagespeedError}` : ""}.</p>
              )}
            </Card>
          )}

          {h && (
            <Card title="Controles">
              <dl className="divide-y divide-slate-100">
                <Row label="Geldige HTTPS">{yesNo(scan?.https?.valid)}</Row>
                <Row label="Mobiel (viewport)">{yesNo(h.hasViewport)}</Row>
                <Row label="CTA boven de vouw">{h.cta.found ? <span>{h.cta.text}</span> : yesNo(false)}</Row>
                <Row label="Contactformulier">{yesNo(h.contactForm.found)}</Row>
                <Row label="Klikbaar telefoonnummer">{yesNo(h.telLinks > 0)}</Row>
                <Row label="Online afspraak/offerte">{h.bookingTool.found ? <span>{h.bookingTool.via}</span> : yesNo(false)}</Row>
                <Row label="Copyrightjaar">{h.copyrightYear ?? "niet gevonden"}</Row>
                <Row label="Titel">{h.title ? <span className="line-clamp-1">{h.title}</span> : yesNo(false)}</Row>
                <Row label="Meta description">{yesNo(!!h.metaDescription)}</Row>
                <Row label="Open Graph">{yesNo(h.hasOpenGraph)}</Row>
              </dl>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
