export const LEAD_STATUSES = ["nieuw", "benaderd", "reactie", "gesprek", "klant", "afgewezen"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABELS: Record<LeadStatus, string> = {
  nieuw: "Nieuw",
  benaderd: "Benaderd",
  reactie: "Reactie",
  gesprek: "Gesprek",
  klant: "Klant",
  afgewezen: "Afgewezen",
};

export const PLATFORMS = ["wordpress", "wix", "squarespace", "jimdo", "webflow", "framer", "onbekend"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  wordpress: "WordPress",
  wix: "Wix",
  squarespace: "Squarespace",
  jimdo: "Jimdo",
  webflow: "Webflow",
  framer: "Framer",
  onbekend: "Onbekend",
};

export const SCAN_STATUS_LABELS: Record<string, string> = {
  niet_gescand: "Niet gescand",
  klaar: "Gescand",
  niet_bereikbaar: "Niet bereikbaar",
  geen_website: "Geen website",
  robots_geblokkeerd: "Geblokkeerd door robots.txt",
  fout: "Fout bij scannen",
};

export const SOURCE_LABELS: Record<string, string> = {
  google_places: "Google Places",
  openstreetmap: "OpenStreetMap",
  csv: "CSV-import",
  handmatig: "Handmatig",
};

export function isLeadStatus(v: unknown): v is LeadStatus {
  return typeof v === "string" && (LEAD_STATUSES as readonly string[]).includes(v);
}
