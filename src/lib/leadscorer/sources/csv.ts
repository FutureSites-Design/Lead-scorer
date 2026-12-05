import { parse } from "csv-parse/sync";
import type { FoundCompany } from "../types";

const ALIASES: Record<string, keyof FoundCompany | "industry"> = {
  naam: "companyName",
  bedrijfsnaam: "companyName",
  bedrijf: "companyName",
  name: "companyName",
  website: "website",
  url: "website",
  site: "website",
  plaats: "city",
  stad: "city",
  woonplaats: "city",
  city: "city",
  telefoon: "phone",
  telefoonnummer: "phone",
  tel: "phone",
  phone: "phone",
  adres: "address",
  branche: "industry",
};

export interface CsvCompany extends FoundCompany {
  industry?: string | null;
}

/** Leest een CSV met kolommen naam, website, plaats, telefoon (komma of puntkomma). */
export function parseCompaniesCsv(text: string): { companies: CsvCompany[]; errors: string[] } {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: Record<string, string>[] = parse(clean, {
    columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
    delimiter,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });
  const errors: string[] = [];
  const companies: CsvCompany[] = [];
  rows.forEach((row, i) => {
    if (Object.values(row).every((v) => !v)) return;
    const c: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      const field = ALIASES[k];
      if (field && v) c[field] = v;
    }
    if (!c.companyName) {
      errors.push(`Regel ${i + 2}: kolom "naam" ontbreekt of is leeg`);
      return;
    }
    companies.push({
      companyName: c.companyName,
      website: c.website ?? null,
      city: c.city ?? null,
      phone: c.phone ?? null,
      address: c.address ?? null,
      industry: c.industry ?? null,
      source: "csv",
    });
  });
  if (rows.length > 0 && companies.length === 0 && !Object.keys(rows[0]).some((k) => ALIASES[k] === "companyName")) {
    errors.unshift('Geen kolom "naam" gevonden. Verwacht: naam, website, plaats, telefoon');
  }
  return { companies, errors };
}
