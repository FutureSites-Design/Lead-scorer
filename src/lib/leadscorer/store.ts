import type { Lead, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { domainOf, isOwnWebsite, normalizeWebsite } from "./domain";
import type { FoundCompany } from "./types";

/** Vult alleen lege velden aan, zodat handmatige wijzigingen in het CRM blijven staan. */
function fillBlanks(existing: Lead, c: FoundCompany, industry: string | null): Prisma.LeadUpdateInput {
  const data: Prisma.LeadUpdateInput = {};
  if (!existing.address && c.address) data.address = c.address;
  if (!existing.city && c.city) data.city = c.city;
  if (!existing.phone && c.phone) data.phone = c.phone;
  if (!existing.category && c.category) data.category = c.category;
  if (!existing.industry && industry) data.industry = industry;
  if (!existing.placeId && c.placeId) data.placeId = c.placeId;
  if (!existing.osmId && c.osmId) data.osmId = c.osmId;
  return data;
}

async function findExisting(c: FoundCompany, domain: string | null): Promise<Lead | null> {
  if (domain) {
    const byDomain = await prisma.lead.findUnique({ where: { domain } });
    if (byDomain) return byDomain;
  }
  if (c.placeId) {
    const byPlace = await prisma.lead.findUnique({ where: { placeId: c.placeId } });
    if (byPlace) return byPlace;
  }
  if (c.osmId) {
    const byOsm = await prisma.lead.findUnique({ where: { osmId: c.osmId } });
    if (byOsm) return byOsm;
  }
  if (!domain) {
    // Zonder website: op naam en plaats.
    return prisma.lead.findFirst({ where: { companyName: c.companyName, city: c.city ?? null, domain: null } });
  }
  return null;
}

/**
 * Slaat gevonden bedrijven op als leads. Ontdubbelt op domein (en op place_id,
 * OSM-id of naam+plaats als er geen website is). Geeft de lead-id's terug in
 * volgorde, zonder dubbelen.
 */
export async function upsertCompanies(
  companies: Array<FoundCompany & { industry?: string | null }>,
  industry: string | null,
): Promise<{ ids: string[]; created: number; merged: number }> {
  const ids: string[] = [];
  let created = 0;
  let merged = 0;
  for (const c of companies) {
    const own = isOwnWebsite(c.website);
    const website = own ? normalizeWebsite(c.website) : null;
    const domain = own ? domainOf(c.website) : null;
    const ind = c.industry ?? industry;
    const existing = await findExisting(c, domain);
    let id: string;
    if (existing) {
      const data = fillBlanks(existing, c, ind);
      if (Object.keys(data).length) await prisma.lead.update({ where: { id: existing.id }, data });
      id = existing.id;
      merged++;
    } else {
      const lead = await prisma.lead.create({
        data: {
          companyName: c.companyName,
          industry: ind,
          city: c.city ?? null,
          address: c.address ?? null,
          website,
          domain,
          phone: c.phone ?? null,
          category: c.category ?? null,
          noWebsite: !own,
          source: c.source,
          placeId: c.placeId ?? null,
          osmId: c.osmId ?? null,
          scanData: !own && c.website ? { socialLink: c.website } : undefined,
        },
      });
      id = lead.id;
      created++;
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return { ids, created, merged };
}
