/**
 * Koppeling met Prospect CRM.
 *
 * Het CRM (geinstalleerd als desktop-app) start dit script en stuurt via stdin
 * een JSON-lijst met contacten: [{ "id": "...", "name": "...", "website": "..." }].
 * Per contact schrijft het script een regel JSON naar stdout, zodat het CRM de
 * voortgang live kan tonen:
 *   {"type":"start","total":12}
 *   {"type":"result","id":"...","score":73,"reasons":[...],...}
 *   {"type":"done","total":12}
 *
 * Geen database, geen AI: alleen de scan en de regels uit scoring.config.json.
 * Gebruik met de hand: echo '[{"id":"1","name":"Test","website":"example.com"}]' | npm run crm-score
 */
import { loadConfig } from "../src/lib/leadscorer/config";
import { isOwnWebsite, normalizeWebsite } from "../src/lib/leadscorer/domain";
import { RateLimitedQueue } from "../src/lib/leadscorer/queue";
import { scanSite } from "../src/lib/leadscorer/scan/scanSite";
import { scoreScan } from "../src/lib/leadscorer/scoring";

try {
  process.loadEnvFile(".env");
} catch {
  // geen .env: PageSpeed werkt dan zonder sleutel (trager, sneller een limiet)
}

interface InContact {
  id: string;
  name?: string;
  website?: string;
}

const out = (o: unknown) => process.stdout.write(JSON.stringify(o) + "\n");

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function scoreOne(c: InContact) {
  const config = loadConfig();
  const now = new Date();
  const site = isOwnWebsite(c.website) ? normalizeWebsite(c.website) : null;
  const explain = (reasons: { code: string; points: number; detail?: string }[]) =>
    reasons.map((r) => ({
      ...r,
      label: config.regels[r.code]?.label ?? r.code,
      uitleg: config.regels[r.code]?.uitleg ?? "",
    }));

  if (!site) {
    const { score, reasons } = scoreScan({ status: "geen_website" }, config, now);
    return { type: "result", id: c.id, score, status: "geen_website", platform: null, reasons: explain(reasons), scannedAt: now.toISOString() };
  }
  const scan = await scanSite(site);
  const { score, reasons } = scoreScan(scan, config, now);
  const h = scan.html;
  return {
    type: "result",
    id: c.id,
    score,
    status: scan.status,
    error: scan.error,
    url: scan.finalUrl ?? scan.url ?? site,
    platform: scan.platform?.platform ?? null,
    reasons: explain(reasons),
    facts: h
      ? {
          title: h.title,
          hasViewport: h.hasViewport,
          copyrightYear: h.copyrightYear,
          cta: h.cta.found,
          contactForm: h.contactForm.found,
          telLinks: h.telLinks,
          bookingTool: h.bookingTool.found,
          performance: scan.pagespeed?.performance ?? null,
          lcpMs: scan.pagespeed?.lcpMs ?? null,
          https: scan.https?.valid ?? null,
        }
      : null,
    scannedAt: scan.scannedAt,
  };
}

async function main() {
  const raw = (await readStdin()).trim();
  const input: InContact[] = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(input)) throw new Error("Verwacht een JSON-lijst met contacten");
  out({ type: "start", total: input.length });

  const queue = new RateLimitedQueue(5);
  let done = 0;
  await Promise.all(
    input.map((c) =>
      queue.run(async () => {
        try {
          out(await scoreOne(c));
        } catch (err) {
          out({ type: "result", id: c.id, score: null, status: "fout", error: err instanceof Error ? err.message : String(err), reasons: [], scannedAt: new Date().toISOString() });
        }
        done++;
      }),
    ),
  );
  out({ type: "done", total: done });
}

main().catch((err) => {
  out({ type: "error", message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
