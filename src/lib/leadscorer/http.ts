import { HttpError, retryAfterMs } from "./queue";

export const USER_AGENT = `Mozilla/5.0 (compatible; FutureSitesLeadScorer/1.0; +${
  process.env.SCANNER_CONTACT_URL || "https://futuresites.net"
})`;
/** Token waarmee we in robots.txt naar eigen regels zoeken. */
export const ROBOTS_TOKEN = "futuresitesleadscorer";

export const MAX_HTML_BYTES = 2_000_000;

/** Fetch met timeout en nette user agent. */
export function fetchWithTimeout(url: string, init: RequestInit & { timeoutMs?: number } = {}) {
  const { timeoutMs = 15_000, headers, ...rest } = init;
  return fetch(url, {
    ...rest,
    headers: { "user-agent": USER_AGENT, "accept-language": "nl-NL,nl;q=0.9,en;q=0.5", ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/** Leest maximaal `limit` bytes van de body, zodat enorme pagina's ons niet vastzetten. */
export async function readLimited(res: Response, limit = MAX_HTML_BYTES): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    if (size >= limit) {
      await reader.cancel().catch(() => {});
      break;
    }
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

/** JSON ophalen, met HttpError bij een foutstatus (zodat withRetry kan beslissen). */
export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await fetchWithTimeout(url, init);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new HttpError(res.status, `HTTP ${res.status} bij ${new URL(url).host}: ${body.slice(0, 300)}`, retryAfterMs(res));
  }
  return (await res.json()) as T;
}
