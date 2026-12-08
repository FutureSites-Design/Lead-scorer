/**
 * Scoort een losse website zonder database: scan plus de regels uit scoring.config.json.
 * Gebruikt door de Snelscan-pagina (API) en door scripts/crm-score.ts.
 */
import { loadConfig } from "./config";
import { isOwnWebsite, normalizeWebsite } from "./domain";
import { scanSite } from "./scan/scanSite";
import { scoreScan } from "./scoring";

export interface QuickReason {
  code: string;
  points: number;
  detail?: string;
  label: string;
  uitleg: string;
}

export interface QuickResult {
  score: number | null;
  status: string;
  error?: string;
  url: string | null;
  platform: string | null;
  reasons: QuickReason[];
  facts: {
    title: string | null;
    hasViewport: boolean;
    copyrightYear: number | null;
    cta: boolean;
    contactForm: boolean;
    telLinks: number;
    bookingTool: boolean;
    performance: number | null;
    lcpMs: number | null;
    https: boolean | null;
  } | null;
  scannedAt: string;
}

export async function quickScore(website: string | undefined, opts: { pagespeed?: boolean } = {}): Promise<QuickResult> {
  const config = loadConfig();
  const now = new Date();
  const explain = (reasons: { code: string; points: number; detail?: string }[]): QuickReason[] =>
    reasons.map((r) => ({ ...r, label: config.regels[r.code]?.label ?? r.code, uitleg: config.regels[r.code]?.uitleg ?? "" }));

  const site = isOwnWebsite(website) ? normalizeWebsite(website) : null;
  if (!site) {
    const { score, reasons } = scoreScan({ status: "geen_website" }, config, now);
    return { score, status: "geen_website", url: null, platform: null, reasons: explain(reasons), facts: null, scannedAt: now.toISOString() };
  }
  const scan = await scanSite(site, opts);
  const { score, reasons } = scoreScan(scan, config, now);
  const h = scan.html;
  return {
    score,
    status: scan.status,
    error: scan.error,
    url: scan.finalUrl ?? scan.url ?? site,
    platform: scan.platform?.platform ?? null,
    reasons: explain(reasons),
    facts: h
      ? {
          title: h.title,
          hasViewport: h.hasViewport,
          copyrightYear: h.copyrightYear,
          cta: h.cta.found,
          contactForm: h.contactForm.found,
          telLinks: h.telLinks,
          bookingTool: h.bookingTool.found,
          performance: scan.pagespeed?.performance ?? null,
          lcpMs: scan.pagespeed?.lcpMs ?? null,
          https: scan.https?.valid ?? null,
        }
      : null,
    scannedAt: scan.scannedAt,
  };
}
