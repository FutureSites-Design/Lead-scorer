import type { Platform } from "../../leads/constants";
import type { PlatformResult } from "./types";

interface Signature {
  platform: Exclude<Platform, "onbekend">;
  generator: RegExp;
  html: string[];
  headers: Array<[string, RegExp]>;
}

const SIGNATURES: Signature[] = [
  {
    platform: "framer",
    generator: /framer/i,
    html: ["framerusercontent.com", "data-framer-", "framer.website", "events.framer.com"],
    headers: [["server", /framer/i]],
  },
  {
    platform: "webflow",
    generator: /webflow/i,
    html: ["data-wf-page", "data-wf-site", "assets.website-files.com", "cdn.prod.website-files.com", "webflow.js"],
    headers: [],
  },
  {
    platform: "wix",
    generator: /wix/i,
    html: ["static.wixstatic.com", "static.parastorage.com", "wix-bolt", "_wixCIDX"],
    headers: [["x-wix-request-id", /.*/]],
  },
  {
    platform: "squarespace",
    generator: /squarespace/i,
    html: ["static1.squarespace.com", "squarespace-cdn.com", "This is Squarespace"],
    headers: [["server", /squarespace/i]],
  },
  {
    platform: "jimdo",
    generator: /jimdo/i,
    html: ["jimstatic.com", "jimcdn.com", "jimdosite.com", "jimdo.com"],
    headers: [],
  },
  {
    platform: "wordpress",
    generator: /wordpress/i,
    html: ["/wp-content/", "/wp-includes/", "api.w.org"],
    headers: [
      ["link", /api\.w\.org/i],
      ["x-powered-by", /wp engine|wordpress/i],
    ],
  },
];

/**
 * Bepaalt het platform op basis van meta generator, headers en bekende paden
 * in de HTML. De meta generator weegt het zwaarst.
 */
export function detectPlatform(html: string, headers: Record<string, string>, generator: string | null): PlatformResult {
  if (generator) {
    for (const s of SIGNATURES)
      if (s.generator.test(generator)) return { platform: s.platform, evidence: [`meta generator: ${generator}`] };
  }
  let best: PlatformResult = { platform: "onbekend", evidence: [] };
  for (const s of SIGNATURES) {
    const evidence: string[] = [];
    for (const [name, re] of s.headers) {
      const v = headers[name];
      if (v !== undefined && re.test(v)) evidence.push(`header ${name}`);
    }
    for (const needle of s.html) if (html.includes(needle)) evidence.push(`verwijzing naar ${needle}`);
    if (evidence.length > best.evidence.length) best = { platform: s.platform, evidence };
  }
  return best;
}
