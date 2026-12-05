import type { Lead, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { loadConfig } from "./config";
import { RateLimitedQueue } from "./queue";
import { scanSite } from "./scan/scanSite";
import type { ScanResult } from "./scan/types";
import { scoreScan } from "./scoring";
import { findCompanies } from "./sources";
import type { CsvCompany } from "./sources/csv";
import { upsertCompanies } from "./store";
import type { SearchInput } from "./types";

/** Maximaal 5 websites tegelijk scannen. */
export const SCAN_CONCURRENCY = 5;

const running = new Set<string>();

function isFresh(lead: Lead, cacheDays: number, now = Date.now()) {
  return !!lead.scannedAt && now - lead.scannedAt.getTime() < cacheDays * 86_400_000;
}

async function log(jobId: string, msg: string) {
  const job = await prisma.scanJob.findUnique({ where: { id: jobId }, select: { log: true } });
  const lines = [...((job?.log as string[] | null) ?? []), `${new Date().toLocaleTimeString("nl-NL")} ${msg}`].slice(-50);
  await prisma.scanJob.update({ where: { id: jobId }, data: { log: lines, message: msg } });
}

/** Scant één lead en slaat score, redenen, platform en ruwe data op. */
export async function scanLead(lead: Lead): Promise<Lead> {
  const config = loadConfig();
  let scan: ScanResult | { status: "geen_website"; scannedAt: string; socialLink?: string };
  if (lead.noWebsite || !lead.website) {
    const prev = (lead.scanData as { socialLink?: string } | null) ?? {};
    scan = { status: "geen_website", scannedAt: new Date().toISOString(), socialLink: prev.socialLink };
  } else {
    scan = await scanSite(lead.website);
  }
  const { score, reasons } = scoreScan(scan, config);
  return prisma.lead.update({
    where: { id: lead.id },
    data: {
      score,
      reasons: reasons as unknown as Prisma.InputJsonValue,
      platform: "platform" in scan && scan.platform ? scan.platform.platform : lead.noWebsite ? null : "onbekend",
      scanData: scan as unknown as Prisma.InputJsonValue,
      scanStatus: scan.status,
      scannedAt: new Date(),
    },
  });
}

/** Scant de leads van een job, met cache en een limiet op gelijktijdigheid. */
async function scanLeads(jobId: string, leadIds: string[], force: boolean) {
  const { cacheDagen } = loadConfig();
  const leads = await prisma.lead.findMany({ where: { id: { in: leadIds } } });
  const toScan = leads.filter((l) => force || !isFresh(l, cacheDagen));
  const skipped = leads.length - toScan.length;
  await prisma.scanJob.update({ where: { id: jobId }, data: { phase: "scannen", total: leads.length, done: skipped, skipped } });
  if (skipped) await log(jobId, `${skipped} lead(s) overgeslagen: gescand in de laatste ${cacheDagen} dagen`);

  const queue = new RateLimitedQueue(SCAN_CONCURRENCY);
  await Promise.all(
    toScan.map((lead) =>
      queue.run(async () => {
        let failed = 0;
        try {
          const updated = await scanLead(lead);
          if (updated.scanStatus !== "klaar" && updated.scanStatus !== "geen_website") failed = 1;
          await log(jobId, `${lead.companyName}: ${updated.score ?? "geen"} punten (${updated.scanStatus})`);
        } catch (err) {
          failed = 1;
          await prisma.lead.update({ where: { id: lead.id }, data: { scanStatus: "fout", scannedAt: new Date() } }).catch(() => {});
          await log(jobId, `${lead.companyName}: fout bij scannen (${(err as Error).message.slice(0, 120)})`);
        }
        await prisma.scanJob.update({ where: { id: jobId }, data: { done: { increment: 1 }, failed: { increment: failed } } });
      }),
    ),
  );
}

async function runJob(jobId: string, work: () => Promise<void>) {
  if (running.has(jobId)) return;
  running.add(jobId);
  try {
    await work();
    await prisma.scanJob.update({ where: { id: jobId }, data: { phase: "klaar", finishedAt: new Date() } });
    await log(jobId, "Klaar");
  } catch (err) {
    await prisma.scanJob.update({
      where: { id: jobId },
      data: { phase: "fout", message: (err as Error).message.slice(0, 500), finishedAt: new Date() },
    });
  } finally {
    running.delete(jobId);
  }
}

/** Start een zoekopdracht op de achtergrond en geeft direct het job-id terug. */
export async function startSearchJob(input: SearchInput, opts: { await?: boolean } = {}) {
  const job = await prisma.scanJob.create({ data: { kind: "zoeken", input: input as unknown as Prisma.InputJsonValue, phase: "zoeken" } });
  const p = runJob(job.id, async () => {
    await log(job.id, `Zoeken naar "${input.industry}" in ${input.city}`);
    const { companies, usedSource } = await findCompanies(input, (m) => void log(job.id, m));
    const { ids, created, merged } = await upsertCompanies(companies, input.industry);
    await prisma.scanJob.update({ where: { id: job.id }, data: { leadIds: ids } });
    await log(job.id, `${companies.length} bedrijven via ${usedSource === "google_places" ? "Google Places" : "OpenStreetMap"}: ${created} nieuw, ${merged} al bekend`);
    await scanLeads(job.id, ids, false);
  });
  if (opts.await) await p;
  else p.catch(() => {});
  return job.id;
}

export async function startCsvJob(companies: CsvCompany[], industry: string | null) {
  const job = await prisma.scanJob.create({ data: { kind: "csv", input: { aantal: companies.length, industry }, phase: "zoeken" } });
  runJob(job.id, async () => {
    const { ids, created, merged } = await upsertCompanies(companies, industry);
    await prisma.scanJob.update({ where: { id: job.id }, data: { leadIds: ids } });
    await log(job.id, `CSV: ${created} nieuw, ${merged} al bekend`);
    await scanLeads(job.id, ids, false);
  }).catch(() => {});
  return job.id;
}

/** "Opnieuw scannen": negeert de cache. */
export async function startRescanJob(leadIds: string[]) {
  const job = await prisma.scanJob.create({ data: { kind: "opnieuw", input: { leadIds }, phase: "scannen", leadIds } });
  runJob(job.id, () => scanLeads(job.id, leadIds, true)).catch(() => {});
  return job.id;
}

/** Herberekent alle scores met de huidige config, zonder opnieuw te scannen. */
export async function rescoreAll(): Promise<number> {
  const config = loadConfig();
  const leads = await prisma.lead.findMany({ where: { scanData: { not: undefined }, scannedAt: { not: null } } });
  let n = 0;
  for (const lead of leads) {
    const scan = lead.scanData as unknown as ScanResult | null;
    if (!scan?.status) continue;
    const { score, reasons } = scoreScan(scan, config);
    await prisma.lead.update({ where: { id: lead.id }, data: { score, reasons: reasons as unknown as Prisma.InputJsonValue } });
    n++;
  }
  return n;
}
