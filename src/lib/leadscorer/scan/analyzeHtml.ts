import { load, type CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";
import type { ScoringConfig } from "../config";
import type { HtmlChecks } from "./types";

type Herkenning = ScoringConfig["herkenning"];

const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "svg", "head"]);
const BUTTON_ATTR = /(^|[\s_-])(btn|button|cta|knop)|Button/;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Woordenlijst naar regex die alleen hele woorden matcht ("bel" wel, "belasting" niet). */
export function wordsRegex(words: string[]): RegExp {
  const alt = [...words].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(${alt})(?![\\p{L}\\p{N}])`, "iu");
}

function clean(s: string | undefined | null): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

function isButtonLike($: CheerioAPI, el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === "button") return true;
  if (tag === "input") return /^(submit|button)$/i.test($(el).attr("type") ?? "");
  const a = el.attribs ?? {};
  if (a.role === "button") return true;
  const attrText = [a.class, a.id, a["data-framer-name"], a["data-testid"], a["data-element_type"], a["data-hook"]]
    .filter(Boolean)
    .join(" ");
  return BUTTON_ATTR.test(attrText);
}

function elementLabel($: CheerioAPI, el: Element): string {
  const $el = $(el);
  return clean([$el.text(), $el.attr("aria-label"), $el.attr("value"), $el.attr("title")].filter(Boolean).join(" "));
}

/**
 * CTA boven de vouw, zonder browser: we lopen de DOM in leesvolgorde af en
 * tellen zichtbare tekst. Alles voordat er `bovenDeVouwTekens` tekens tekst
 * voorbij zijn gekomen, geldt als "boven de vouw". Een CTA is een knop-achtig
 * element (button, of link met een knop-class) met een CTA-woord erin.
 */
export function findCtaAboveFold($: CheerioAPI, herkenning: Herkenning): { found: boolean; text?: string } {
  const re = wordsRegex(herkenning.ctaWoorden);
  const limit = herkenning.bovenDeVouwTekens;
  let seen = 0;
  let result: { found: boolean; text?: string } = { found: false };

  const walk = (node: AnyNode): boolean => {
    if (seen > limit) return true;
    if (node.type === "text") {
      seen += clean((node as unknown as { data: string }).data).length;
      return false;
    }
    if (node.type !== "tag" && node.type !== "root") return false;
    const el = node as Element;
    if (node.type === "tag") {
      const tag = el.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) return false;
      if ((tag === "a" || tag === "button" || tag === "input") && isButtonLike($, el)) {
        const label = elementLabel($, el);
        const href = el.attribs?.href ?? "";
        if (re.test(label) || (/^tel:/i.test(href) && label)) {
          result = { found: true, text: label.slice(0, 80) };
          return true;
        }
      }
    }
    for (const child of el.children ?? []) if (walk(child)) return true;
    return false;
  };

  const body = $("body").get(0);
  if (body) walk(body);
  return result;
}

function findContactForm($: CheerioAPI, rawHtml: string, herkenning: Herkenning): { found: boolean; via?: string } {
  let via: string | undefined;
  $("form").each((_, form) => {
    if (via) return;
    const $f = $(form);
    const action = ($f.attr("action") ?? "").toLowerCase();
    if ($f.attr("role") === "search" || /search|zoek|[?&]s=/.test(action)) return;
    if ($f.find('input[type="password"]').length) return;
    const fields = $f
      .find("input, textarea, select")
      .filter((_, i) => !/^(hidden|submit|button|checkbox|radio|search)$/i.test($(i).attr("type") ?? ""));
    const hasTextarea = $f.find("textarea").length > 0;
    const hasEmailOrTel =
      $f.find('input[type="email"], input[type="tel"]').length > 0 ||
      $f.find("input").filter((_, i) => /mail|telefoon|phone/i.test(`${$(i).attr("name")} ${$(i).attr("id")}`)).length > 0;
    const isNewsletter = /nieuwsbrief|newsletter|subscribe|inschrijven/i.test(clean($f.text())) && !hasTextarea;
    if (isNewsletter) return;
    if (hasTextarea || (hasEmailOrTel && fields.length >= 3)) via = hasTextarea ? "formulier met berichtveld" : "formulier";
  });
  if (via) return { found: true, via };
  const lower = rawHtml.toLowerCase();
  const service = herkenning.formulierDiensten.find((s) => lower.includes(s.toLowerCase()));
  return service ? { found: true, via: service } : { found: false };
}

function findBookingTool($: CheerioAPI, rawHtml: string, herkenning: Herkenning): { found: boolean; via?: string } {
  const lower = rawHtml.toLowerCase();
  const domain = herkenning.boekingsDomeinen.find((d) => lower.includes(d.toLowerCase()));
  if (domain) return { found: true, via: domain };
  const re = wordsRegex(herkenning.boekingsTeksten);
  let via: string | undefined;
  $("a, button").each((_, el) => {
    if (via) return;
    const label = elementLabel($, el as Element);
    const m = label.match(re);
    if (m) via = `knop "${label.slice(0, 60)}"`;
  });
  return via ? { found: true, via } : { found: false };
}

/** Hoogste jaartal bij een copyrightteken in de footer (of het einde van de pagina). */
export function findCopyrightYear($: CheerioAPI): number | null {
  const footer = clean($("footer, [class*='footer'], [id*='footer']").text());
  const bodyText = clean($("body").text());
  const text = footer || bodyText.slice(-3000);
  const re = /(?:©|\(c\)|copyright|&copy;)[^0-9]{0,40}((?:19|20)\d{2})(?:\s*[-–/]\s*((?:19|20)\d{2}))?/gi;
  let max: number | null = null;
  for (const m of text.matchAll(re)) {
    for (const y of [m[1], m[2]]) {
      const n = y ? Number(y) : NaN;
      if (Number.isFinite(n) && (max === null || n > max)) max = n;
    }
  }
  return max;
}

function findLegacyTags($: CheerioAPI, rawHtml: string): string[] {
  const found: string[] = [];
  if (
    $('object[type*="flash"], embed[src$=".swf"], embed[type*="flash"], param[value$=".swf"]').length ||
    /swfobject|\.swf["'?]/i.test(rawHtml)
  )
    found.push("Flash");
  for (const tag of ["marquee", "blink", "font", "center", "frameset", "frame", "applet", "bgsound"])
    if ($(tag).length) found.push(`<${tag}>`);
  return found;
}

function hasTableLayout($: CheerioAPI): boolean {
  if ($("table table").length) return true;
  let layout = false;
  $("table").each((_, t) => {
    const $t = $(t);
    if ($t.find("th").length) return;
    const layoutAttrs = ["width", "cellpadding", "cellspacing", "bgcolor"].some((a) => $t.attr(a) !== undefined);
    const heavy = $t.find("img").length >= 3 || $t.find("a").length >= 10 || $t.find("p, div").length >= 5;
    if (layoutAttrs && heavy) layout = true;
  });
  return layout;
}

function findContactPage($: CheerioAPI, pageUrl: string): string | null {
  let found: string | null = null;
  const base = new URL(pageUrl);
  $("a[href]").each((_, a) => {
    if (found) return;
    const href = $(a).attr("href") ?? "";
    const label = clean($(a).text());
    if (!/contact/i.test(href) && !/^contact/i.test(label)) return;
    try {
      const u = new URL(href, base);
      if (/^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, "") === base.hostname.replace(/^www\./, "")) {
        u.hash = "";
        if (u.toString() !== base.toString()) found = u.toString();
      }
    } catch {
      /* ongeldige link, overslaan */
    }
  });
  return found;
}

/** Alle HTML-controles. Pure functie: zelfde invoer geeft altijd dezelfde uitkomst. */
export function analyzeHtml(html: string, pageUrl: string, herkenning: Herkenning): HtmlChecks {
  const $ = load(html);
  const generator = $('meta[name="generator" i]').attr("content")?.trim() || null;
  const viewport = $('meta[name="viewport" i]').attr("content")?.trim() || null;
  const bookingTool = findBookingTool($, html, herkenning);
  const contactForm = findContactForm($, html, herkenning);
  const legacyTags = findLegacyTags($, html);
  // Vanaf hier zonder scripts en styles, zodat tekstcontroles geen code lezen.
  $("script, style, noscript, template").remove();
  return {
    title: clean($("title").first().text()) || null,
    metaDescription: $('meta[name="description" i]').attr("content")?.trim() || null,
    hasViewport: !!viewport && /width\s*=/i.test(viewport),
    viewportContent: viewport,
    hasOpenGraph: $('meta[property^="og:"]').length > 0,
    copyrightYear: findCopyrightYear($),
    legacyTags,
    tableLayout: hasTableLayout($),
    contactForm,
    telLinks: $('a[href^="tel:" i]').length,
    cta: findCtaAboveFold($, herkenning),
    bookingTool,
    generator,
    contactPageUrl: findContactPage($, pageUrl),
  };
}

/** Alleen de formuliercontrole, voor de losse contactpagina. */
export function analyzeContactPage(html: string, herkenning: Herkenning) {
  const $ = load(html);
  return { contactForm: findContactForm($, html, herkenning), bookingTool: findBookingTool($, html, herkenning) };
}
