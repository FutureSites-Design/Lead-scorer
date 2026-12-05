import { fetchJson } from "../http";
import { RateLimitedQueue, withRetry } from "../queue";
import type { PageSpeedResult } from "./types";

// Met sleutel: 400 verzoeken per 100 s. Zonder sleutel is het quotum klein, dus rustiger aan.
const queue = process.env.PAGESPEED_API_KEY ? new RateLimitedQueue(4, 300) : new RateLimitedQueue(1, 2000);

interface PsiResponse {
  lighthouseResult?: {
    categories?: Record<string, { score: number | null }>;
    audits?: Record<string, { numericValue?: number }>;
  };
}

const pct = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v * 100) : null);

export function parsePageSpeed(json: PsiResponse): PageSpeedResult {
  const lr = json.lighthouseResult ?? {};
  const cats = lr.categories ?? {};
  const audits = lr.audits ?? {};
  const lcp = audits["largest-contentful-paint"]?.numericValue;
  const cls = audits["cumulative-layout-shift"]?.numericValue;
  return {
    performance: pct(cats.performance?.score),
    lcpMs: typeof lcp === "number" ? Math.round(lcp) : null,
    cls: typeof cls === "number" ? Math.round(cls * 1000) / 1000 : null,
    seo: pct(cats.seo?.score),
    accessibility: pct(cats.accessibility?.score),
    bestPractices: pct(cats["best-practices"]?.score),
    fetchedAt: new Date().toISOString(),
  };
}

/** PageSpeed Insights, mobiele strategie. */
export async function runPageSpeed(url: string): Promise<PageSpeedResult> {
  const params = new URLSearchParams({ url, strategy: "mobile", locale: "nl" });
  for (const c of ["performance", "seo", "accessibility", "best-practices"]) params.append("category", c);
  if (process.env.PAGESPEED_API_KEY) params.set("key", process.env.PAGESPEED_API_KEY);
  const endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`;
  const json = await queue.run(() =>
    withRetry(() => fetchJson<PsiResponse>(endpoint, { timeoutMs: 120_000 }), { retries: 2, baseDelayMs: 5000 }),
  );
  return parsePageSpeed(json);
}
