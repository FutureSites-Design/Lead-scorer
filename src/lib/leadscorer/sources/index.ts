import type { FoundCompany, SearchInput } from "../types";
import { searchGooglePlaces } from "./googlePlaces";
import { searchOverpass } from "./overpass";

/**
 * Zoekt bedrijven. Google Places als er een sleutel is (of expliciet gekozen),
 * met OpenStreetMap als terugvaloptie bij een fout of ontbrekende sleutel.
 */
export async function findCompanies(
  input: SearchInput,
  log: (msg: string) => void,
): Promise<{ companies: FoundCompany[]; usedSource: string }> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const wantGoogle = input.source !== "openstreetmap";
  if (wantGoogle && key) {
    try {
      const companies = await searchGooglePlaces(input.industry, input.city, input.maxResults, key, log);
      return { companies, usedSource: "google_places" };
    } catch (err) {
      log(`Google Places mislukt (${(err as Error).message.slice(0, 160)}), terugvallen op OpenStreetMap`);
    }
  } else if (input.source === "google_places") {
    log("Geen GOOGLE_PLACES_API_KEY ingesteld, terugvallen op OpenStreetMap");
  }
  const companies = await searchOverpass(input.industry, input.city, input.maxResults);
  return { companies, usedSource: "openstreetmap" };
}
