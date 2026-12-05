import { describe, expect, it } from "vitest";
import { domainOf, isOwnWebsite, normalizeWebsite } from "@/lib/leadscorer/domain";
import { validateConfig } from "@/lib/leadscorer/config";
import { isAllowed, parseRobots } from "@/lib/leadscorer/scan/robots";
import { parsePageSpeed } from "@/lib/leadscorer/scan/pagespeed";
import { parseCompaniesCsv } from "@/lib/leadscorer/sources/csv";
import { buildOverpassQuery, mapOverpassElement } from "@/lib/leadscorer/sources/overpass";

describe("domein en ontdubbelen", () => {
  it("normaliseert varianten naar hetzelfde domein", () => {
    for (const v of ["www.VanDijk.nl", "https://vandijk.nl/contact", "http://www.vandijk.nl/", "vandijk.nl"])
      expect(domainOf(v)).toBe("vandijk.nl");
  });
  it("voegt https toe en weigert onzin", () => {
    expect(normalizeWebsite("vandijk.nl")).toBe("https://vandijk.nl/");
    expect(normalizeWebsite("geen site")).toBeNull();
    expect(normalizeWebsite("")).toBeNull();
  });
  it("social media telt niet als eigen website", () => {
    expect(isOwnWebsite("https://www.facebook.com/bakkerijsmit")).toBe(false);
    expect(isOwnWebsite("https://bakkerijsmit.nl")).toBe(true);
  });
});

describe("robots.txt", () => {
  const txt = `User-agent: *\nDisallow: /admin\nAllow: /admin/publiek\n\nUser-agent: FutureSitesLeadScorer\nDisallow: /`;
  it("gebruikt de specifieke groep voor onze bot", () => {
    expect(isAllowed(parseRobots(txt, "futuresitesleadscorer"), "/")).toBe(false);
  });
  it("valt terug op * met langste match", () => {
    const rules = parseRobots(txt, "andere-bot");
    expect(isAllowed(rules, "/")).toBe(true);
    expect(isAllowed(rules, "/admin/x")).toBe(false);
    expect(isAllowed(rules, "/admin/publiek/x")).toBe(true);
  });
  it("lege robots.txt staat alles toe", () => expect(isAllowed(parseRobots("", "x"), "/")).toBe(true));
  it("ondersteunt * en $", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /*.pdf$", "x");
    expect(isAllowed(rules, "/brochure.pdf")).toBe(false);
    expect(isAllowed(rules, "/brochure.pdf?x=1")).toBe(true);
  });
});

describe("CSV-import", () => {
  it("leest puntkomma-CSV met BOM en Nederlandse kolommen", () => {
    const { companies, errors } = parseCompaniesCsv("﻿Naam;Website;Plaats;Telefoon\nVan Dijk;vandijk.nl;Ede;0318 123456\n;;;\nSmit;;Wageningen;\n");
    expect(errors).toEqual([]);
    expect(companies).toHaveLength(2);
    expect(companies[0]).toMatchObject({ companyName: "Van Dijk", website: "vandijk.nl", city: "Ede", phone: "0318 123456", source: "csv" });
    expect(companies[1].website).toBeNull();
  });
  it("meldt een ontbrekende naam-kolom", () => {
    const { errors } = parseCompaniesCsv("bedrijf_x,url\nA,b.nl");
    expect(errors[0]).toMatch(/naam/);
  });
});

describe("OpenStreetMap", () => {
  it("bouwt een query met de juiste tag voor makelaars", () => {
    const q = buildOverpassQuery("makelaar", "Ede", 5);
    expect(q).toContain('["office"="estate_agent"]');
    expect(q).toContain('area["name"="Ede"]');
  });
  it("zoekt op naam bij een onbekende branche, zonder query-injectie", () => {
    expect(buildOverpassQuery('yoga"]', "Ede", 5)).toContain('["name"~"yoga]",i]');
  });
  it("zet een OSM-element om naar een bedrijf", () => {
    const c = mapOverpassElement(
      { type: "node", id: 42, tags: { name: "Makelaar X", "addr:street": "Grotestraat", "addr:housenumber": "1", "addr:city": "Ede", "contact:website": "https://x.nl", phone: "0318" } },
      "Ede",
    );
    expect(c).toMatchObject({ companyName: "Makelaar X", address: "Grotestraat 1, Ede", website: "https://x.nl", osmId: "node/42" });
  });
});

describe("PageSpeed en config", () => {
  it("haalt score, LCP en CLS uit de API-respons", () => {
    const r = parsePageSpeed({
      lighthouseResult: {
        categories: { performance: { score: 0.34 }, seo: { score: 0.9 } },
        audits: { "largest-contentful-paint": { numericValue: 6234.5 }, "cumulative-layout-shift": { numericValue: 0.1234 } },
      },
    });
    expect(r).toMatchObject({ performance: 34, lcpMs: 6235, cls: 0.123, seo: 90, accessibility: null });
  });
  it("geeft een duidelijke fout bij een kapotte config", () => {
    expect(() => validateConfig({ cacheDagen: 14, regels: { X: { gewicht: "veel" } }, herkenning: {} })).toThrow(/regel X/);
  });
});
