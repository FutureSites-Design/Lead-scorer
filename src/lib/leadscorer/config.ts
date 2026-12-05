import fs from "node:fs";
import path from "node:path";

export interface RuleConfig {
  actief: boolean;
  gewicht: number;
  label: string;
  uitleg: string;
  drempel?: number;
  drempelMs?: number;
  maxJarenOud?: number;
  platforms?: string[];
}

export interface ScoringConfig {
  versie: number;
  cacheDagen: number;
  regels: Record<string, RuleConfig>;
  herkenning: {
    ctaWoorden: string[];
    bovenDeVouwTekens: number;
    boekingsDomeinen: string[];
    boekingsTeksten: string[];
    formulierDiensten: string[];
  };
}

export const RULE_CODES = [
  "NO_WEBSITE",
  "SITE_UNREACHABLE",
  "NO_SSL",
  "NO_HTTPS_REDIRECT",
  "NO_VIEWPORT",
  "SLOW_MOBILE",
  "MEDIOCRE_MOBILE",
  "SLOW_LCP",
  "HIGH_CLS",
  "NO_CTA",
  "NO_CONTACT_FORM",
  "NO_TEL_LINK",
  "NO_BOOKING_TOOL",
  "OUTDATED_COPYRIGHT",
  "NO_TITLE",
  "NO_META_DESCRIPTION",
  "NO_OPEN_GRAPH",
  "LEGACY_TAGS",
  "TABLE_LAYOUT",
  "DIY_PLATFORM",
  "MODERN_FAST_PLATFORM",
] as const;

export function configPath(): string {
  return process.env.SCORING_CONFIG_PATH || path.join(process.cwd(), "scoring.config.json");
}

/** Controleert de config en geeft duidelijke Nederlandse foutmeldingen. */
export function validateConfig(raw: unknown): ScoringConfig {
  const c = raw as ScoringConfig;
  const problems: string[] = [];
  if (!c || typeof c !== "object") throw new Error("scoring.config.json is geen geldig object");
  if (typeof c.cacheDagen !== "number") problems.push('"cacheDagen" moet een getal zijn');
  if (!c.regels || typeof c.regels !== "object") problems.push('"regels" ontbreekt');
  else
    for (const [code, r] of Object.entries(c.regels)) {
      if (typeof r.gewicht !== "number") problems.push(`regel ${code}: "gewicht" moet een getal zijn`);
      if (typeof r.actief !== "boolean") problems.push(`regel ${code}: "actief" moet true of false zijn`);
      if (!r.label) problems.push(`regel ${code}: "label" ontbreekt`);
    }
  const h = c.herkenning;
  if (!h) problems.push('"herkenning" ontbreekt');
  else
    for (const key of ["ctaWoorden", "boekingsDomeinen", "boekingsTeksten", "formulierDiensten"] as const)
      if (!Array.isArray(h[key])) problems.push(`herkenning.${key} moet een lijst zijn`);
  if (problems.length) throw new Error(`Fout in scoring.config.json: ${problems.join("; ")}`);
  return c;
}

let cache: { mtimeMs: number; config: ScoringConfig } | null = null;

/** Leest de config van schijf. Wijzigingen gelden direct, zonder herstart. */
export function loadConfig(): ScoringConfig {
  const p = configPath();
  const { mtimeMs } = fs.statSync(p);
  if (cache && cache.mtimeMs === mtimeMs) return cache.config;
  const config = validateConfig(JSON.parse(fs.readFileSync(p, "utf8")));
  cache = { mtimeMs, config };
  return config;
}
