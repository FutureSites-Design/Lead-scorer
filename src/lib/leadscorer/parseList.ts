/** Leest regels als "url", "naam;url", "naam,url" of "naam<tab>url" (plakken uit Excel of Sheets). */
export function parseInput(text: string): { naam: string; invoer: string }[] {
  const out: { naam: string; invoer: string }[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\t|;|,(?=\s*\S+\.\S+\s*$)/).map((p) => p.trim()).filter(Boolean);
    let invoer = parts[parts.length - 1];
    let naam = parts.length > 1 ? parts.slice(0, -1).join(" ") : "";
    // Staat de url vooraan? Draai het dan om.
    if (parts.length > 1 && /\.[a-z]{2,}/i.test(parts[0]) && !/\.[a-z]{2,}/i.test(invoer)) {
      invoer = parts[0];
      naam = parts.slice(1).join(" ");
    }
    const dedupe = invoer.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({ naam, invoer });
  }
  return out;
}
