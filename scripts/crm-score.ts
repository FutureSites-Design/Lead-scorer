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
import { quickScore } from "../src/lib/leadscorer/quickscore";
import { RateLimitedQueue } from "../src/lib/leadscorer/queue";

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
  return { type: "result", id: c.id, ...(await quickScore(c.website)) };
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
