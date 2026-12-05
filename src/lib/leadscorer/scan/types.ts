import type { Platform } from "../../leads/constants";

export interface HtmlChecks {
  title: string | null;
  metaDescription: string | null;
  hasViewport: boolean;
  viewportContent: string | null;
  hasOpenGraph: boolean;
  copyrightYear: number | null;
  legacyTags: string[];
  tableLayout: boolean;
  contactForm: { found: boolean; via?: string };
  telLinks: number;
  cta: { found: boolean; text?: string };
  bookingTool: { found: boolean; via?: string };
  generator: string | null;
  contactPageUrl: string | null;
}

export interface PlatformResult {
  platform: Platform;
  evidence: string[];
}

export interface PageSpeedResult {
  performance: number | null; // 0 tot 100
  lcpMs: number | null;
  cls: number | null;
  seo: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  fetchedAt: string;
}

export type ScanStatus = "klaar" | "niet_bereikbaar" | "geen_website" | "robots_geblokkeerd" | "fout";

export interface ScanResult {
  status: ScanStatus;
  error?: string;
  url?: string;
  finalUrl?: string;
  httpStatus?: number;
  https?: { valid: boolean; error?: string; redirectsHttpToHttps: boolean | null };
  html?: HtmlChecks;
  platform?: PlatformResult;
  pagespeed?: PageSpeedResult | null;
  pagespeedError?: string;
  contactPageChecked?: string;
  durationMs?: number;
  scannedAt: string;
}
