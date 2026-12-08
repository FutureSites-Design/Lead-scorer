import { describe, expect, it } from "vitest";
import { parseInput } from "../src/lib/leadscorer/parseList";

describe("parseInput (Snelscan)", () => {
  it("leest losse urls, naam;url, tabs uit Excel en slaat dubbele en lege regels over", () => {
    const text = [
      "jansen.nl",
      "",
      "Autobedrijf De Vries;devries-auto.nl",
      "Studio Noord\thttps://www.studionoord.nl/",
      "https://jansen.nl/",
      "voorbeeld.nl;Bakkerij Bol",
      "Kapper Kim, kapperkim.nl",
    ].join("\n");
    expect(parseInput(text)).toEqual([
      { naam: "", invoer: "jansen.nl" },
      { naam: "Autobedrijf De Vries", invoer: "devries-auto.nl" },
      { naam: "Studio Noord", invoer: "https://www.studionoord.nl/" },
      { naam: "Bakkerij Bol", invoer: "voorbeeld.nl" },
      { naam: "Kapper Kim", invoer: "kapperkim.nl" },
    ]);
  });
});
