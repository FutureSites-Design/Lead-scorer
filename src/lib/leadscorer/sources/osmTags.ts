/**
 * Vertaling van Nederlandse branchenamen naar OpenStreetMap-tags.
 * Onbekende branches worden gezocht op naam.
 */
export const OSM_TAGS: Record<string, string[]> = {
  makelaar: ['["office"="estate_agent"]'],
  makelaars: ['["office"="estate_agent"]'],
  kapper: ['["shop"="hairdresser"]'],
  kapsalon: ['["shop"="hairdresser"]'],
  barbier: ['["shop"="hairdresser"]'],
  tandarts: ['["amenity"="dentist"]', '["healthcare"="dentist"]'],
  huisarts: ['["amenity"="doctors"]'],
  fysiotherapeut: ['["healthcare"="physiotherapist"]'],
  fysiotherapie: ['["healthcare"="physiotherapist"]'],
  dierenarts: ['["amenity"="veterinary"]'],
  restaurant: ['["amenity"="restaurant"]'],
  cafe: ['["amenity"="cafe"]', '["amenity"="pub"]'],
  café: ['["amenity"="cafe"]', '["amenity"="pub"]'],
  hotel: ['["tourism"="hotel"]'],
  bakker: ['["shop"="bakery"]'],
  slager: ['["shop"="butcher"]'],
  bloemist: ['["shop"="florist"]'],
  schoonheidssalon: ['["shop"="beauty"]'],
  nagelstudio: ['["shop"="beauty"]["beauty"="nails"]'],
  advocaat: ['["office"="lawyer"]'],
  notaris: ['["office"="notary"]'],
  accountant: ['["office"="accountant"]'],
  administratiekantoor: ['["office"="accountant"]'],
  boekhouder: ['["office"="accountant"]'],
  verzekeringen: ['["office"="insurance"]'],
  hypotheekadviseur: ['["office"="financial_advisor"]', '["office"="financial"]'],
  garage: ['["shop"="car_repair"]'],
  autobedrijf: ['["shop"="car"]', '["shop"="car_repair"]'],
  rijschool: ['["amenity"="driving_school"]'],
  loodgieter: ['["craft"="plumber"]'],
  installateur: ['["craft"="hvac"]', '["craft"="plumber"]', '["craft"="electrician"]'],
  elektricien: ['["craft"="electrician"]'],
  schilder: ['["craft"="painter"]'],
  aannemer: ['["craft"="builder"]', '["office"="construction_company"]'],
  bouwbedrijf: ['["craft"="builder"]', '["office"="construction_company"]'],
  timmerman: ['["craft"="carpenter"]'],
  hovenier: ['["craft"="gardener"]'],
  fotograaf: ['["craft"="photographer"]', '["shop"="photo"]'],
  sportschool: ['["leisure"="fitness_centre"]'],
  fietsenmaker: ['["shop"="bicycle"]'],
  opticien: ['["shop"="optician"]'],
  apotheek: ['["amenity"="pharmacy"]'],
};

export function osmFiltersFor(industry: string): string[] {
  const key = industry.trim().toLowerCase();
  if (OSM_TAGS[key]) return OSM_TAGS[key];
  const safe = key.replace(/["\\]/g, "");
  return [`["name"~"${safe}",i]`];
}
