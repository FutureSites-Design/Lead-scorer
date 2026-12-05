import type { Lead, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { loadConfig } from "../leadscorer/config";
import type { Reason } from "../leadscorer/types";
import { isLeadStatus } from "./constants";

export interface LeadFilters {
  minScore?: number;
  industry?: string;
  platform?: string;
  status?: string;
  q?: string;
  sort?: "score" | "companyName" | "scannedAt" | "createdAt";
  dir?: "asc" | "desc";
  inPipeline?: boolean;
}

export function filtersFromParams(p: URLSearchParams): LeadFilters {
  const num = (v: string | null) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);
  const sort = p.get("sort");
  return {
    minScore: num(p.get("minScore")),
    industry: p.get("industry") || undefined,
    platform: p.get("platform") || undefined,
    status: p.get("status") || undefined,
    q: p.get("q") || undefined,
    sort: sort === "companyName" || sort === "scannedAt" || sort === "createdAt" ? sort : "score",
    dir: p.get("dir") === "asc" ? "asc" : "desc",
  };
}

export async function findLeads(f: LeadFilters): Promise<Lead[]> {
  const where: Prisma.LeadWhereInput = {};
  if (f.minScore != null && f.minScore > 0) where.score = { gte: f.minScore };
  if (f.industry) where.industry = f.industry;
  if (f.platform === "geen_website") where.noWebsite = true;
  else if (f.platform) where.platform = f.platform;
  if (f.status && isLeadStatus(f.status)) where.status = f.status;
  if (f.q) where.OR = [{ companyName: { contains: f.q } }, { domain: { contains: f.q } }, { city: { contains: f.q } }];
  if (f.inPipeline != null) where.inPipeline = f.inPipeline;
  const sort = f.sort ?? "score";
  return prisma.lead.findMany({
    where,
    orderBy: [{ [sort]: { sort: f.dir ?? "desc", nulls: "last" } }, { companyName: "asc" }],
    take: 2000,
  });
}

export async function filterOptions() {
  const [industries, platforms] = await Promise.all([
    prisma.lead.findMany({ where: { industry: { not: null } }, distinct: ["industry"], select: { industry: true } }),
    prisma.lead.findMany({ where: { platform: { not: null } }, distinct: ["platform"], select: { platform: true } }),
  ]);
  return {
    industries: industries.map((i) => i.industry!).sort(),
    platforms: platforms.map((p) => p.platform!).sort(),
  };
}

/** Redenen in gewone taal, met label en uitleg uit de config. */
export function explainReasons(reasons: unknown) {
  const regels = loadConfig().regels;
  return ((reasons as Reason[] | null) ?? []).map((r) => ({
    ...r,
    label: regels[r.code]?.label ?? r.code,
    uitleg: regels[r.code]?.uitleg ?? "",
  }));
}

function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV met puntkomma en BOM, zodat Excel in het Nederlands hem direct goed opent. */
export function leadsToCsv(leads: Lead[]): string {
  const header = ["bedrijfsnaam", "branche", "plaats", "website", "telefoon", "score", "platform", "status", "scanstatus", "redenen", "gescand_op"];
  const rows = leads.map((l) =>
    [
      l.companyName,
      l.industry,
      l.city,
      l.noWebsite ? "geen website" : l.website,
      l.phone,
      l.score,
      l.platform,
      l.status,
      l.scanStatus,
      explainReasons(l.reasons)
        .map((r) => (r.detail ? `${r.label} (${r.detail})` : r.label))
        .join(" | "),
      l.scannedAt?.toISOString().slice(0, 10),
    ]
      .map(csvCell)
      .join(";"),
  );
  return "﻿" + [header.join(";"), ...rows].join("\r\n") + "\r\n";
}
