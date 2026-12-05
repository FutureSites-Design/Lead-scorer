/**
 * Proefscan vanaf de command line.
 * Gebruik: npm run scan -- <branche> <plaats> [aantal] [--bron=openstreetmap|google_places] [--csv=pad]
 * Voorbeeld: npm run scan -- makelaar Ede 5
 */
import fs from "node:fs";
import { prisma } from "../src/lib/db";
import { loadConfig } from "../src/lib/leadscorer/config";
import { startCsvJob, startSearchJob } from "../src/lib/leadscorer/jobs";
import { parseCompaniesCsv } from "../src/lib/leadscorer/sources/csv";

async function main() {
  const args = process.argv.slice(2);
  const flags = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
  const [industry = "makelaar", city = "Ede", count = "5"] = args.filter((a) => !a.startsWith("--"));

  let jobId: string;
  if (flags.csv) {
    const { companies, errors } = parseCompaniesCsv(fs.readFileSync(flags.csv, "utf8"));
    errors.forEach((e) => console.warn(e));
    jobId = await startCsvJob(companies, industry);
  } else {
    console.log(`Proefscan: ${count} x "${industry}" in ${city}\n`);
    jobId = await startSearchJob(
      { industry, city, maxResults: Number(count), source: (flags.bron as "openstreetmap" | "google_places") ?? "auto" },
      { await: false },
    );
  }

  let lastLog = 0;
  for (;;) {
    const job = await prisma.scanJob.findUniqueOrThrow({ where: { id: jobId } });
    const log = (job.log as string[] | null) ?? [];
    log.slice(lastLog).forEach((l) => console.log("  " + l));
    lastLog = log.length;
    if (job.phase === "klaar" || job.phase === "fout") {
      if (job.phase === "fout") console.error(`\nMislukt: ${job.message}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  const job = await prisma.scanJob.findUniqueOrThrow({ where: { id: jobId } });
  const ids = (job.leadIds as string[] | null) ?? [];
  const leads = await prisma.lead.findMany({ where: { id: { in: ids } }, orderBy: { score: { sort: "desc", nulls: "last" } } });
  const regels = loadConfig().regels;
  console.log("\nUitkomst:\n");
  for (const l of leads) {
    console.log(`${String(l.score ?? "-").padStart(3)}  ${l.companyName}  (${l.noWebsite ? "geen website" : l.domain})  [${l.platform ?? "-"}, ${l.scanStatus}]`);
    for (const r of (l.reasons as Array<{ code: string; points: number; detail?: string }>) ?? [])
      console.log(`       ${r.points > 0 ? "+" : ""}${r.points}  ${regels[r.code]?.label ?? r.code}${r.detail ? ` (${r.detail})` : ""}`);
  }
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
