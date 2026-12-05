import { fetchJson } from "../http";
import { RateLimitedQueue, withRetry } from "../queue";
import type { FoundCompany } from "../types";

const BASE = "https://places.googleapis.com/v1";
// Places API (New): ruim binnen het standaardquotum blijven.
const queue = new RateLimitedQueue(4, 120);

interface TextSearchResponse {
  places?: Array<{ id: string }>;
  nextPageToken?: string;
}

interface PlaceDetails {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  addressComponents?: Array<{ longText: string; types: string[] }>;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  primaryTypeDisplayName?: { text: string };
  primaryType?: string;
  businessStatus?: string;
}

const DETAIL_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "addressComponents",
  "nationalPhoneNumber",
  "internationalPhoneNumber",
  "websiteUri",
  "primaryType",
  "primaryTypeDisplayName",
  "businessStatus",
].join(",");

function headers(apiKey: string, fieldMask: string) {
  return { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask, "content-type": "application/json" };
}

/** Text Search (alleen place_id's, goedkoop) gevolgd door Place Details per resultaat. */
export async function searchGooglePlaces(
  industry: string,
  city: string,
  maxResults: number,
  apiKey: string,
  onProgress?: (msg: string) => void,
): Promise<FoundCompany[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const body = {
      textQuery: `${industry} in ${city}`,
      languageCode: "nl",
      regionCode: "NL",
      pageSize: Math.min(20, maxResults - ids.length),
      ...(pageToken ? { pageToken } : {}),
    };
    const res = await queue.run(() =>
      withRetry(() =>
        fetchJson<TextSearchResponse>(`${BASE}/places:searchText`, {
          method: "POST",
          headers: headers(apiKey, "places.id,nextPageToken"),
          body: JSON.stringify(body),
        }),
      ),
    );
    for (const p of res.places ?? []) if (!ids.includes(p.id)) ids.push(p.id);
    pageToken = res.nextPageToken;
  } while (pageToken && ids.length < maxResults);

  onProgress?.(`Google Places: ${ids.length} bedrijven gevonden, details ophalen`);

  const details = await Promise.all(
    ids.slice(0, maxResults).map((id) =>
      queue.run(() =>
        withRetry(() =>
          fetchJson<PlaceDetails>(`${BASE}/places/${encodeURIComponent(id)}?languageCode=nl&regionCode=NL`, {
            headers: headers(apiKey, DETAIL_FIELDS),
          }),
        ),
      ),
    ),
  );

  return details
    .filter((d) => d.businessStatus !== "CLOSED_PERMANENTLY")
    .map((d) => ({
      companyName: d.displayName?.text ?? "Onbekend bedrijf",
      address: d.formattedAddress ?? null,
      city: d.addressComponents?.find((c) => c.types.includes("locality"))?.longText ?? city,
      phone: d.nationalPhoneNumber ?? d.internationalPhoneNumber ?? null,
      website: d.websiteUri ?? null,
      category: d.primaryTypeDisplayName?.text ?? d.primaryType ?? null,
      placeId: d.id,
      source: "google_places" as const,
    }));
}
