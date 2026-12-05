import { describe, expect, it } from "vitest";
import { analyzeHtml } from "@/lib/leadscorer/scan/analyzeHtml";
import { detectPlatform } from "@/lib/leadscorer/scan/platform";
import type { PageSpeedResult, ScanResult } from "@/lib/leadscorer/scan/types";
import { scoreScan } from "@/lib/leadscorer/scoring";
import { fixture, NOW, realConfig } from "./helpers";

const config = realConfig();

function psi(performance: number, lcpMs: number, cls = 0.01): PageSpeedResult {
  return { performance, lcpMs, cls, seo: 90, accessibility: 90, bestPractices: 90, fetchedAt: NOW.toISOString() };
}

function scanFromFixture(name: string, extra: Partial<ScanResult> = {}): ScanResult {
  const html = analyzeHtml(fixture(name), "https://voorbeeld.nl/", config.herkenning);
  return {
    status: "klaar",
    url: "https://voorbeeld.nl/",
    finalUrl: "https://voorbeeld.nl/",
    https: { valid: true, redirectsHttpToHttps: true },
    html,
    platform: detectPlatform(fixture(name), {}, html.generator),
    pagespeed: psi(95, 1500),
    scannedAt: NOW.toISOString(),
    ...extra,
  };
}

const codes = (r: { reasons: { code: string }[] }) => r.reasons.map((x) => x.code).sort();

describe("scoreScan", () => {
  it("geen website: alleen NO_WEBSITE", () => {
    const r = scoreScan({ status: "geen_website" }, config, NOW);
    expect(r).toEqual({ score: 40, reasons: [{ code: "NO_WEBSITE", points: 40 }] });
  });

  it("onbereikbare site krijgt SITE_UNREACHABLE met de reden als detail", () => {
    const r = scoreScan({ status: "niet_bereikbaar", error: "domein bestaat niet of heeft geen DNS", scannedAt: "" }, config, NOW);
    expect(r.score).toBe(30);
    expect(r.reasons[0]).toEqual({ code: "SITE_UNREACHABLE", points: 30, detail: "domein bestaat niet of heeft geen DNS" });
  });

  it("geblokkeerd door robots.txt of scanfout: geen score", () => {
    expect(scoreScan({ status: "robots_geblokkeerd", scannedAt: "" }, config, NOW)).toEqual({ score: null, reasons: [] });
    expect(scoreScan({ status: "fout", scannedAt: "" }, config, NOW)).toEqual({ score: null, reasons: [] });
  });

  it("verouderde, trage site zonder SSL: alle regels raken en de score wordt afgekapt op 100", () => {
    const r = scoreScan(
      scanFromFixture("verouderd.html", {
        https: { valid: false, error: "site draait op http", redirectsHttpToHttps: null },
        pagespeed: psi(23, 6200, 0.4),
      }),
      config,
      NOW,
    );
    expect(codes(r)).toEqual(
      [
        "HIGH_CLS",
        "LEGACY_TAGS",
        "NO_BOOKING_TOOL",
        "NO_CONTACT_FORM",
        "NO_CTA",
        "NO_META_DESCRIPTION",
        "NO_OPEN_GRAPH",
        "NO_SSL",
        "NO_TEL_LINK",
        "NO_VIEWPORT",
        "OUTDATED_COPYRIGHT",
        "SLOW_LCP",
        "SLOW_MOBILE",
        "TABLE_LAYOUT",
      ].sort(),
    );
    expect(r.score).toBe(100);
    expect(r.reasons.find((x) => x.code === "SLOW_MOBILE")).toEqual({
      code: "SLOW_MOBILE",
      points: 25,
      detail: "prestatiescore 23/100, 6,2 s LCP",
    });
    expect(r.reasons.find((x) => x.code === "SLOW_LCP")?.detail).toBe("6,2 s LCP");
    expect(r.reasons.find((x) => x.code === "OUTDATED_COPYRIGHT")?.detail).toBe("© 2015");
    expect(r.reasons.find((x) => x.code === "HIGH_CLS")?.detail).toBe("CLS 0,40");
  });

  it("goede WordPress-site met matige snelheid: lage score", () => {
    const r = scoreScan(scanFromFixture("modern-wordpress.html", { pagespeed: psi(72, 3100) }), config, NOW);
    expect(codes(r)).toEqual(["MEDIOCRE_MOBILE"]);
    expect(r.score).toBe(10);
  });

  it("snelle Framer-site: negatieve regel, score 0", () => {
    const r = scoreScan(scanFromFixture("framer.html", { pagespeed: psi(94, 1200) }), config, NOW);
    expect(codes(r)).toEqual(["MODERN_FAST_PLATFORM", "NO_BOOKING_TOOL"]);
    expect(r.score).toBe(0);
  });

  it("trage Framer-site krijgt geen korting", () => {
    const r = scoreScan(scanFromFixture("framer.html", { pagespeed: psi(41, 5000) }), config, NOW);
    expect(codes(r)).not.toContain("MODERN_FAST_PLATFORM");
    expect(r.score).toBe(25 + 10 + 5);
  });

  it("Wix-site: doe-het-zelf, oud jaartal (2023 is meer dan 2 jaar oud in 2026)", () => {
    const r = scoreScan(scanFromFixture("wix.html"), config, NOW);
    expect(codes(r)).toEqual(
      ["DIY_PLATFORM", "NO_BOOKING_TOOL", "NO_CONTACT_FORM", "NO_CTA", "NO_META_DESCRIPTION", "NO_OPEN_GRAPH", "NO_TEL_LINK", "OUTDATED_COPYRIGHT"].sort(),
    );
    expect(r.score).toBe(5 + 5 + 10 + 15 + 5 + 3 + 5 + 10);
  });

  it("jaartal van precies 2 jaar oud telt nog niet als verouderd", () => {
    const scan = scanFromFixture("wix.html");
    scan.html!.copyrightYear = 2024;
    expect(codes(scoreScan(scan, config, NOW))).not.toContain("OUTDATED_COPYRIGHT");
  });

  it("zonder PageSpeed-data: geen snelheidsregels, wel de rest", () => {
    const r = scoreScan(scanFromFixture("modern-wordpress.html", { pagespeed: null }), config, NOW);
    expect(r).toEqual({ score: 0, reasons: [] });
  });

  it("http zonder doorverwijzing naar https", () => {
    const r = scoreScan(scanFromFixture("modern-wordpress.html", { https: { valid: true, redirectsHttpToHttps: false } }), config, NOW);
    expect(codes(r)).toEqual(["NO_HTTPS_REDIRECT"]);
  });

  it("gewichten komen uit de config: aanpassen en uitzetten werkt zonder codewijziging", () => {
    const custom = structuredClone(config);
    custom.regels.NO_WEBSITE.gewicht = 75;
    expect(scoreScan({ status: "geen_website" }, custom, NOW).score).toBe(75);
    custom.regels.NO_WEBSITE.actief = false;
    expect(scoreScan({ status: "geen_website" }, custom, NOW)).toEqual({ score: 0, reasons: [] });
  });

  it("drempel voor trage mobiele site komt uit de config", () => {
    const custom = structuredClone(config);
    custom.regels.SLOW_MOBILE.drempel = 80;
    const r = scoreScan(scanFromFixture("modern-wordpress.html", { pagespeed: psi(72, 2000) }), custom, NOW);
    expect(codes(r)).toEqual(["SLOW_MOBILE"]);
  });

  it("score wordt nooit negatief", () => {
    const custom = structuredClone(config);
    custom.regels.MODERN_FAST_PLATFORM.gewicht = -500;
    expect(scoreScan(scanFromFixture("framer.html"), custom, NOW).score).toBe(0);
  });
});
