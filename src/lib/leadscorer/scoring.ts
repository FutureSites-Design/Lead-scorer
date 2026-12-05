import { PLATFORM_LABELS, type Platform } from "../leads/constants";
import type { RuleConfig, ScoringConfig } from "./config";
import type { ScanResult } from "./scan/types";
import type { Reason } from "./types";

const nl1 = (n: number) => n.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nl2 = (n: number) => n.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatSeconds = (ms: number) => `${nl1(ms / 1000)} s`;

export interface ScoreOutcome {
  /** null als er niets te beoordelen viel (robots.txt blokkeert, scanfout) */
  score: number | null;
  reasons: Reason[];
}

/**
 * Berekent de score uit een scanresultaat. Pure functie: geen netwerk,
 * geen database, geen AI. Elke regel met gewicht staat in scoring.config.json.
 */
export function scoreScan(scan: ScanResult | { status: "geen_website" }, config: ScoringConfig, now = new Date()): ScoreOutcome {
  const reasons: Reason[] = [];
  const rule = (code: string): RuleConfig | null => {
    const r = config.regels[code];
    return r && r.actief ? r : null;
  };
  const add = (code: string, detail?: string) => {
    const r = rule(code);
    if (r) reasons.push(detail ? { code, points: r.gewicht, detail } : { code, points: r.gewicht });
  };

  if (scan.status === "geen_website") {
    add("NO_WEBSITE");
    return finish(reasons);
  }
  const s = scan as ScanResult;
  if (s.status === "niet_bereikbaar") {
    add("SITE_UNREACHABLE", s.error);
    return finish(reasons);
  }
  if (s.status !== "klaar" || !s.html) return { score: null, reasons: [] };

  const h = s.html;
  const psi = s.pagespeed ?? null;
  const platform = (s.platform?.platform ?? "onbekend") as Platform;

  // Beveiliging
  if (s.https && !s.https.valid) add("NO_SSL", s.https.error);
  if (s.https?.valid && s.https.redirectsHttpToHttps === false) add("NO_HTTPS_REDIRECT");

  // Mobiel en snelheid
  if (!h.hasViewport) add("NO_VIEWPORT", h.viewportContent ? `viewport: ${h.viewportContent}` : undefined);
  if (psi?.performance != null) {
    const slow = rule("SLOW_MOBILE");
    const mediocre = rule("MEDIOCRE_MOBILE");
    const parts = [`prestatiescore ${psi.performance}/100`];
    if (psi.lcpMs != null) parts.push(`${formatSeconds(psi.lcpMs)} LCP`);
    if (slow && psi.performance < (slow.drempel ?? 50)) add("SLOW_MOBILE", parts.join(", "));
    else if (mediocre && psi.performance < (mediocre.drempel ?? 90)) add("MEDIOCRE_MOBILE", parts.join(", "));
  }
  const lcpRule = rule("SLOW_LCP");
  if (lcpRule && psi?.lcpMs != null && psi.lcpMs > (lcpRule.drempelMs ?? 4000)) add("SLOW_LCP", `${formatSeconds(psi.lcpMs)} LCP`);
  const clsRule = rule("HIGH_CLS");
  if (clsRule && psi?.cls != null && psi.cls > (clsRule.drempel ?? 0.25)) add("HIGH_CLS", `CLS ${nl2(psi.cls)}`);

  // Conversie
  if (!h.cta.found) add("NO_CTA");
  if (!h.contactForm.found) add("NO_CONTACT_FORM");
  if (h.telLinks === 0) add("NO_TEL_LINK");
  if (!h.bookingTool.found) add("NO_BOOKING_TOOL");

  // Veroudering
  const cr = rule("OUTDATED_COPYRIGHT");
  if (cr && h.copyrightYear != null && now.getFullYear() - h.copyrightYear > (cr.maxJarenOud ?? 2))
    add("OUTDATED_COPYRIGHT", `© ${h.copyrightYear}`);
  if (!h.title) add("NO_TITLE");
  if (!h.metaDescription) add("NO_META_DESCRIPTION");
  if (!h.hasOpenGraph) add("NO_OPEN_GRAPH");
  if (h.legacyTags.length) add("LEGACY_TAGS", h.legacyTags.join(", "));
  if (h.tableLayout) add("TABLE_LAYOUT");

  // Platform
  const diy = rule("DIY_PLATFORM");
  if (diy?.platforms?.includes(platform)) add("DIY_PLATFORM", PLATFORM_LABELS[platform]);
  const modern = rule("MODERN_FAST_PLATFORM");
  if (modern?.platforms?.includes(platform) && psi?.performance != null && psi.performance >= (modern.drempel ?? 80))
    add("MODERN_FAST_PLATFORM", `${PLATFORM_LABELS[platform]}, prestatiescore ${psi.performance}/100`);

  return finish(reasons);
}

function finish(reasons: Reason[]): ScoreOutcome {
  const sum = reasons.reduce((t, r) => t + r.points, 0);
  return { score: Math.max(0, Math.min(100, Math.round(sum))), reasons };
}
