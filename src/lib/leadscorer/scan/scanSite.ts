import { loadConfig } from "../config";
import { fetchWithTimeout, readLimited, ROBOTS_TOKEN } from "../http";
import { HttpError } from "../queue";
import { analyzeContactPage, analyzeHtml } from "./analyzeHtml";
import { runPageSpeed } from "./pagespeed";
import { detectPlatform } from "./platform";
import { isAllowed, parseRobots } from "./robots";
import type { ScanResult } from "./types";

const TLS_CODES = new Set([
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_NOT_YET_VALID",
  "ERR_SSL_WRONG_VERSION_NUMBER",
  "EPROTO",
]);

function errorCode(err: unknown): string {
  const e = err as { name?: string; code?: string; cause?: { code?: string; cause?: { code?: string } } };
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "TIMEOUT";
  if ((e?.cause as { message?: string })?.message === "bad port") return "BAD_PORT";
  return e?.cause?.code ?? e?.cause?.cause?.code ?? e?.code ?? "ONBEKEND";
}

export function isTlsError(err: unknown) {
  const c = errorCode(err);
  return TLS_CODES.has(c) || /CERT|SSL|TLS/.test(c);
}

/** Leesbare Nederlandse omschrijving van een netwerkfout. */
export function describeError(err: unknown): string {
  if (err instanceof HttpError) return `server gaf foutcode ${err.status}`;
  const c = errorCode(err);
  const map: Record<string, string> = {
    TIMEOUT: "geen antwoord binnen de tijdslimiet",
    ENOTFOUND: "domein bestaat niet of heeft geen DNS",
    EAI_AGAIN: "DNS tijdelijk niet bereikbaar",
    ECONNREFUSED: "verbinding geweigerd",
    BAD_PORT: "poort niet toegestaan",
    ECONNRESET: "verbinding verbroken",
    EHOSTUNREACH: "server onbereikbaar",
    CERT_HAS_EXPIRED: "certificaat verlopen",
    DEPTH_ZERO_SELF_SIGNED_CERT: "zelfgemaakt certificaat",
    ERR_TLS_CERT_ALTNAME_INVALID: "certificaat hoort bij een ander domein",
  };
  return map[c] ?? (TLS_CODES.has(c) ? `certificaatfout (${c})` : `netwerkfout (${c})`);
}

const robotsCache = new Map<string, Promise<{ allowed: (path: string) => boolean; serverError?: number }>>();

/** robots.txt per origin. 4xx = alles toegestaan, 5xx = niets (RFC 9309). Netwerkfouten gooien door. */
function robotsFor(origin: string) {
  let p = robotsCache.get(origin);
  if (!p) {
    p = (async () => {
      const res = await fetchWithTimeout(`${origin}/robots.txt`, { timeoutMs: 10_000 });
      if (res.status >= 500) return { allowed: () => false, serverError: res.status };
      if (!res.ok) return { allowed: () => true };
      const rules = parseRobots(await readLimited(res, 500_000), ROBOTS_TOKEN);
      return { allowed: (path: string) => isAllowed(rules, path) };
    })();
    robotsCache.set(origin, p);
    p.catch(() => robotsCache.delete(origin));
    setTimeout(() => robotsCache.delete(origin), 60 * 60 * 1000).unref?.();
  }
  return p;
}

async function fetchHtml(url: string) {
  const res = await fetchWithTimeout(url, { redirect: "follow", headers: { accept: "text/html,*/*;q=0.8" } });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => (headers[k] = v));
  const html = /html|text\/plain|^$/.test(res.headers.get("content-type") ?? "") ? await readLimited(res) : "";
  return { res, html, headers, finalUrl: res.url || url };
}

/** Controleert of http:// doorverwijst naar https:// (zonder de redirect te volgen). */
async function checkHttpRedirect(host: string): Promise<boolean | null> {
  try {
    const res = await fetchWithTimeout(`http://${host}/`, { redirect: "manual", timeoutMs: 10_000 });
    await res.body?.cancel().catch(() => {});
    const loc = res.headers.get("location") ?? "";
    return res.status >= 300 && res.status < 400 && /^https:\/\//i.test(loc);
  } catch {
    return null;
  }
}

/**
 * Scant een website. Gooit nooit: elke fout wordt een status in het resultaat,
 * zodat een onbereikbare site de rest van de batch niet stopt.
 */
export async function scanSite(website: string, opts: { pagespeed?: boolean } = {}): Promise<ScanResult> {
  const started = Date.now();
  const scannedAt = new Date().toISOString();
  const herkenning = loadConfig().herkenning;
  let url: URL;
  try {
    url = new URL(website);
  } catch {
    return { status: "fout", error: "ongeldige URL", url: website, scannedAt };
  }
  const host = url.host;
  const path = url.pathname + url.search;

  try {
    // 1. robots.txt, eerst via https. Een certificaatfout zegt ook iets over HTTPS.
    let scheme: "https" | "http" = "https";
    let httpsError: string | undefined;
    let robots;
    try {
      robots = await robotsFor(`https://${host}`);
    } catch (err) {
      if (!isTlsError(err) && errorCode(err) !== "ECONNREFUSED") {
        return { status: "niet_bereikbaar", error: describeError(err), url: website, scannedAt, durationMs: Date.now() - started };
      }
      const code = errorCode(err);
      httpsError = ["ERR_SSL_WRONG_VERSION_NUMBER", "EPROTO", "ECONNREFUSED"].includes(code)
        ? "server biedt geen HTTPS aan"
        : describeError(err);
      scheme = "http";
      try {
        robots = await robotsFor(`http://${host}`);
      } catch (err2) {
        return { status: "niet_bereikbaar", error: describeError(err2), url: website, scannedAt, durationMs: Date.now() - started };
      }
    }
    if (robots.serverError) {
      return { status: "niet_bereikbaar", error: `server gaf foutcode ${robots.serverError}`, url: website, scannedAt, durationMs: Date.now() - started };
    }
    if (!robots.allowed(path || "/")) {
      return { status: "robots_geblokkeerd", error: "robots.txt staat scannen niet toe", url: website, scannedAt, durationMs: Date.now() - started };
    }

    // 2. Homepage en PageSpeed tegelijk.
    const pageUrl = `${scheme}://${host}${path || "/"}`;
    const psiPromise =
      opts.pagespeed === false
        ? Promise.resolve({ result: null, error: "overgeslagen" })
        : runPageSpeed(pageUrl).then(
            (result) => ({ result, error: undefined }),
            (err) => ({ result: null, error: err instanceof HttpError ? `PageSpeed: foutcode ${err.status}` : `PageSpeed: ${describeError(err)}` }),
          );

    let page;
    try {
      page = await fetchHtml(pageUrl);
    } catch (err) {
      const psi = await psiPromise;
      return { status: "niet_bereikbaar", error: describeError(err), url: website, scannedAt, pagespeed: psi.result, durationMs: Date.now() - started };
    }
    if (page.res.status >= 400) {
      const psi = await psiPromise;
      return {
        status: "niet_bereikbaar",
        error: `homepage gaf foutcode ${page.res.status}`,
        url: website,
        finalUrl: page.finalUrl,
        httpStatus: page.res.status,
        pagespeed: psi.result,
        scannedAt,
        durationMs: Date.now() - started,
      };
    }

    const final = new URL(page.finalUrl);
    const httpsValid = final.protocol === "https:" && !httpsError;
    const html = analyzeHtml(page.html, page.finalUrl, herkenning);
    const platform = detectPlatform(page.html, page.headers, html.generator);

    // 3. Contactpagina bekijken als de homepage geen formulier heeft.
    let contactPageChecked: string | undefined;
    if (html.contactPageUrl && (!html.contactForm.found || !html.bookingTool.found)) {
      try {
        const cu = new URL(html.contactPageUrl);
        const cr = await robotsFor(cu.origin);
        if (cr.allowed(cu.pathname + cu.search)) {
          const cp = await fetchHtml(html.contactPageUrl);
          if (cp.res.ok) {
            contactPageChecked = html.contactPageUrl;
            const extra = analyzeContactPage(cp.html, herkenning);
            if (!html.contactForm.found && extra.contactForm.found)
              html.contactForm = { found: true, via: `${extra.contactForm.via} op contactpagina` };
            if (!html.bookingTool.found && extra.bookingTool.found)
              html.bookingTool = { found: true, via: `${extra.bookingTool.via} op contactpagina` };
          }
        }
      } catch {
        /* contactpagina is een extra, geen reden om te falen */
      }
    }

    // 4. WordPress via bekend pad, alleen als het platform nog onbekend is.
    if (platform.platform === "onbekend" && robots.allowed("/wp-json/")) {
      try {
        const wp = await fetchWithTimeout(`${final.origin}/wp-json/`, { timeoutMs: 8_000 });
        const body = wp.ok ? await readLimited(wp, 200_000) : "";
        if (body.includes('"namespaces"')) platform.platform = "wordpress";
        if (platform.platform === "wordpress") platform.evidence.push("pad /wp-json/ bestaat");
      } catch {
        /* geen WordPress of niet bereikbaar */
      }
    }

    const redirectsHttpToHttps = httpsValid ? await checkHttpRedirect(host) : null;
    const psi = await psiPromise;

    return {
      status: "klaar",
      url: website,
      finalUrl: page.finalUrl,
      httpStatus: page.res.status,
      https: { valid: httpsValid, error: httpsError ?? (final.protocol !== "https:" ? "site draait op http" : undefined), redirectsHttpToHttps },
      html,
      platform,
      pagespeed: psi.result,
      pagespeedError: psi.error,
      contactPageChecked,
      scannedAt,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return { status: "fout", error: describeError(err), url: website, scannedAt, durationMs: Date.now() - started };
  }
}
