import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanSite } from "@/lib/leadscorer/scan/scanSite";
import { fixture } from "./helpers";

// Lokale testserver (alleen http). Zo testen we de echte scanner, de
// terugval van https naar http en de foutafhandeling zonder internet.
let server: http.Server;
let base: string;

beforeAll(async () => {
  delete process.env.NODE_USE_ENV_PROXY;
  server = http.createServer((req, res) => {
    if (req.url === "/robots.txt") return res.end("User-agent: *\nDisallow: /prive");
    if (req.url === "/") return res.writeHead(200, { "content-type": "text/html" }).end(fixture("verouderd.html"));
    if (req.url === "/contact.htm")
      return res.writeHead(200, { "content-type": "text/html" }).end('<form><input name="naam"><textarea></textarea></form>');
    if (req.url === "/kapot") return res.writeHead(500).end("fout");
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("scanSite", () => {
  it("scant een http-site, valt terug van https en bekijkt de contactpagina", async () => {
    const r = await scanSite(`https://${base}/`, { pagespeed: false });
    expect(r.status).toBe("klaar");
    expect(r.https?.valid).toBe(false);
    expect(r.https?.error).toBe("server biedt geen HTTPS aan");
    expect(r.html?.copyrightYear).toBe(2015);
    expect(r.html?.contactForm).toEqual({ found: true, via: "formulier met berichtveld op contactpagina" });
    expect(r.contactPageChecked).toBe(`http://${base}/contact.htm`);
  });

  it("respecteert robots.txt", async () => {
    const r = await scanSite(`http://${base}/prive`, { pagespeed: false });
    expect(r.status).toBe("robots_geblokkeerd");
  });

  it("homepage met serverfout wordt 'niet bereikbaar'", async () => {
    const r = await scanSite(`http://${base}/kapot`, { pagespeed: false });
    expect(r).toMatchObject({ status: "niet_bereikbaar", error: "homepage gaf foutcode 500" });
  });

  it("dichte poort crasht niet en wordt 'niet bereikbaar'", async () => {
    const tmp = http.createServer();
    await new Promise<void>((r) => tmp.listen(0, "127.0.0.1", r));
    const port = (tmp.address() as AddressInfo).port;
    await new Promise((r) => tmp.close(r));
    const r = await scanSite(`https://127.0.0.1:${port}/`, { pagespeed: false });
    expect(r.status).toBe("niet_bereikbaar");
    expect(r.error).toBe("verbinding geweigerd");
  });

  it("ongeldige URL geeft een fout-status in plaats van een exceptie", async () => {
    expect((await scanSite("niet een url", { pagespeed: false })).status).toBe("fout");
  });
});
