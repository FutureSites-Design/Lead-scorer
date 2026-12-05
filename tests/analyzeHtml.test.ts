import { describe, expect, it } from "vitest";
import { analyzeHtml, wordsRegex } from "@/lib/leadscorer/scan/analyzeHtml";
import { detectPlatform } from "@/lib/leadscorer/scan/platform";
import { fixture, realConfig } from "./helpers";

const h = realConfig().herkenning;
const analyze = (name: string) => analyzeHtml(fixture(name), "https://voorbeeld.nl/", h);

describe("analyzeHtml: verouderde site", () => {
  const r = analyze("verouderd.html");
  it("ziet ontbrekende mobiele instelling en meta", () => {
    expect(r.hasViewport).toBe(false);
    expect(r.metaDescription).toBeNull();
    expect(r.hasOpenGraph).toBe(false);
    expect(r.title).toBe("Makelaardij De Oude Toren");
  });
  it("vindt het oude copyrightjaar", () => expect(r.copyrightYear).toBe(2015));
  it("vindt oude tags en tabellen-layout", () => {
    expect(r.legacyTags).toEqual(expect.arrayContaining(["Flash", "<marquee>", "<font>", "<center>"]));
    expect(r.tableLayout).toBe(true);
  });
  it("vindt geen conversie-elementen", () => {
    expect(r.cta.found).toBe(false);
    expect(r.contactForm.found).toBe(false);
    expect(r.telLinks).toBe(0);
    expect(r.bookingTool.found).toBe(false);
  });
  it("vindt de contactpagina voor een tweede blik", () => expect(r.contactPageUrl).toBe("https://voorbeeld.nl/contact.htm"));
});

describe("analyzeHtml: moderne WordPress-site", () => {
  const r = analyze("modern-wordpress.html");
  it("heeft alle basis op orde", () => {
    expect(r.hasViewport).toBe(true);
    expect(r.metaDescription).toContain("Van Dijk");
    expect(r.hasOpenGraph).toBe(true);
    expect(r.legacyTags).toEqual([]);
    expect(r.tableLayout).toBe(false);
  });
  it("neemt het hoogste jaar uit een bereik", () => expect(r.copyrightYear).toBe(2026));
  it("vindt CTA, formulier, tel-link en boekingstool", () => {
    expect(r.cta).toEqual({ found: true, text: "Gratis waardebepaling" });
    expect(r.contactForm.found).toBe(true);
    expect(r.telLinks).toBe(1);
    expect(r.bookingTool).toEqual({ found: true, via: "calendly.com" });
  });
  it("detecteert WordPress via meta generator", () => {
    expect(detectPlatform(fixture("modern-wordpress.html"), {}, r.generator).platform).toBe("wordpress");
  });
});

describe("analyzeHtml: Framer en Wix", () => {
  it("herkent een Framer-knop als CTA", () => {
    const r = analyze("framer.html");
    expect(r.cta.found).toBe(true);
    expect(r.cta.text).toBe("Plan een kennismaking");
    expect(detectPlatform(fixture("framer.html"), {}, r.generator).platform).toBe("framer");
  });
  it("telt zoek- en nieuwsbriefformulieren niet als contactformulier", () => {
    const r = analyze("wix.html");
    expect(r.contactForm.found).toBe(false);
  });
  it("telt een gewone menulink 'Contact' niet als CTA-knop", () => {
    expect(analyze("wix.html").cta.found).toBe(false);
  });
  it("herkent Wix zonder meta generator, via bekende paden en headers", () => {
    const res = detectPlatform(fixture("wix.html"), { "x-wix-request-id": "123" }, null);
    expect(res.platform).toBe("wix");
    expect(res.evidence).toContain("header x-wix-request-id");
  });
  it("valt terug op 'onbekend'", () => {
    expect(detectPlatform("<html><body>Hallo</body></html>", {}, null).platform).toBe("onbekend");
  });
});

describe("CTA boven de vouw", () => {
  it("negeert een CTA-knop die pas na veel tekst komt", () => {
    expect(analyze("cta-onder-de-vouw.html").cta.found).toBe(false);
  });
  it("matcht alleen hele woorden", () => {
    const re = wordsRegex(["bel"]);
    expect(re.test("Bel ons")).toBe(true);
    expect(re.test("belasting")).toBe(false);
  });
});
