import { fetchJson } from "../http";
import { RateLimitedQueue, withRetry } from "../queue";
import type { FoundCompany } from "../types";
import { osmFiltersFor } from "./osmTags";

// Overpass is een gedeelde gratis dienst: een verzoek tegelijk, met pauze.
const queue = new RateLimitedQueue(1, 2000);

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  tags?: Record<string, string>;
}

export function buildOverpassQuery(industry: string, city: string, limit: number): string {
  const safeCity = city.trim().replace(/["\\]/g, "");
  const filters = osmFiltersFor(industry);
  const parts = filters.map((f) => `  nwr${f}(area.zoek);`).join("\n");
  return `[out:json][timeout:60];
area["name"="${safeCity}"]["boundary"="administrative"]["admin_level"~"^(8|10)$"]->.zoek;
(
${parts}
);
out center tags ${Math.max(1, limit * 2)};`;
}

export function mapOverpassElement(el: OverpassElement, fallbackCity: string): FoundCompany | null {
  const t = el.tags ?? {};
  if (!t.name) return null;
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const address = [street, [t["addr:postcode"], t["addr:city"]].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    companyName: t.name,
    address: address || null,
    city: t["addr:city"] ?? fallbackCity,
    phone: t.phone ?? t["contact:phone"] ?? null,
    website: t.website ?? t["contact:website"] ?? t.url ?? null,
    category: t.office ?? t.shop ?? t.amenity ?? t.craft ?? t.healthcare ?? t.tourism ?? null,
    osmId: `${el.type}/${el.id}`,
    source: "openstreetmap",
  };
}

export async function searchOverpass(industry: string, city: string, maxResults: number): Promise<FoundCompany[]> {
  const endpoint = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
  const query = buildOverpassQuery(industry, city, maxResults);
  const res = await queue.run(() =>
    withRetry(
      () =>
        fetchJson<{ elements: OverpassElement[] }>(endpoint, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: `data=${encodeURIComponent(query)}`,
          timeoutMs: 90_000,
        }),
      { retries: 3, baseDelayMs: 5000 },
    ),
  );
  const seen = new Set<string>();
  const out: FoundCompany[] = [];
  for (const el of res.elements ?? []) {
    const c = mapOverpassElement(el, city);
    if (!c || seen.has(c.osmId!)) continue;
    seen.add(c.osmId!);
    out.push(c);
    if (out.length >= maxResults) break;
  }
  return out;
}
