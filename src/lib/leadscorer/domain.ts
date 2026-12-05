/**
 * Maakt van een losse invoer ("www.voorbeeld.nl", "http://voorbeeld.nl/pagina")
 * een bruikbare URL. Geeft null terug als het geen website is.
 */
export function normalizeWebsite(input: string | null | undefined): string | null {
  if (!input) return null;
  let raw = input.trim();
  if (!raw || /^(mailto|tel):/i.test(raw)) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw.replace(/^\/+/, "")}`;
  try {
    const url = new URL(raw);
    if (!url.hostname.includes(".")) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** Domein zonder "www." en in kleine letters. Sleutel voor ontdubbelen. */
export function domainOf(input: string | null | undefined): string | null {
  const url = normalizeWebsite(input);
  if (!url) return null;
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
}

/**
 * Domeinen die geen eigen bedrijfswebsite zijn (social media, gidsen).
 * Een bedrijf met alleen zo'n link telt als "geen website".
 */
const NOT_OWN_WEBSITE = [
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "youtube.com",
  "google.com",
  "goo.gl",
  "business.site",
  "telefoonboek.nl",
  "detelefoongids.nl",
  "openingstijden.nl",
  "funda.nl",
  "wa.me",
  "linktr.ee",
];

export function isOwnWebsite(input: string | null | undefined): boolean {
  const d = domainOf(input);
  if (!d) return false;
  return !NOT_OWN_WEBSITE.some((n) => d === n || d.endsWith(`.${n}`));
}
