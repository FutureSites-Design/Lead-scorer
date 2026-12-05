/** Een gevonden bedrijf, ongeacht de bron. */
export interface FoundCompany {
  companyName: string;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  website?: string | null;
  category?: string | null;
  placeId?: string | null;
  osmId?: string | null;
  source: "google_places" | "openstreetmap" | "csv";
}

export interface SearchInput {
  industry: string;
  city: string;
  maxResults: number;
  /** auto = Google als er een sleutel is, anders OpenStreetMap */
  source?: "auto" | "google_places" | "openstreetmap";
}

export interface Reason {
  code: string;
  points: number;
  /** Concrete meetwaarde, bijv. "6,2 s LCP". Leeg als er niets toe te voegen is. */
  detail?: string;
}
