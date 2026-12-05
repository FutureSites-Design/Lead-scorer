# FutureSites CRM: Lead-scorer

De Lead-scorer vindt bedrijven in een branche en plaats, test hun website met vaste regels en geeft elke lead een kansscore van 0 tot 100. Hoe hoger de score, hoe meer FutureSites te winnen heeft.

Er wordt tijdens gebruik **geen AI of LLM** aangeroepen. Alles werkt met vaste regels (`scoring.config.json`) en gewone API's.

## Snel starten

```bash
npm install
cp .env.example .env        # vul daarna de sleutels in (zie hieronder)
npx prisma db push          # maakt de SQLite-database aan
npm run dev                 # http://localhost:3000/lead-scorer
```

Een proefscan vanaf de command line:

```bash
npm run scan -- makelaar Ede 5
npm run scan -- makelaar Ede 5 --bron=openstreetmap
npm run scan -- kapper Wageningen --csv=bedrijven.csv
```

Tests draaien: `npm test`

## Sleutels instellen (`.env`)

| Variabele | Nodig? | Waarvoor |
|---|---|---|
| `DATABASE_URL` | ja | SQLite-bestand, standaard `file:./dev.db` |
| `GOOGLE_PLACES_API_KEY` | aanbevolen | Bron 1: Google Places API (New), Text Search en Place Details |
| `PAGESPEED_API_KEY` | aanbevolen | PageSpeed Insights. Zonder sleutel is het quotum zo laag dat je snel foutcode 429 krijgt |
| `SCANNER_CONTACT_URL` | nee | Komt in de user agent van de scanner, standaard `https://futuresites.net` |
| `OVERPASS_URL` | nee | Andere Overpass-server, standaard `https://overpass-api.de/api/interpreter` |
| `SCORING_CONFIG_PATH` | nee | Ander pad naar de scoreregels |

**Google-sleutels aanmaken**

1. Ga naar Google Cloud Console, maak (of kies) een project en zet facturering aan.
2. Schakel **Places API (New)** en **PageSpeed Insights API** in (APIs en services, Bibliotheek).
3. Maak onder Inloggegevens een API-sleutel aan. Beperk hem tot deze twee API's.
4. Zet de sleutel in `.env` bij `GOOGLE_PLACES_API_KEY` en `PAGESPEED_API_KEY` (mag dezelfde zijn).

`.env` staat in `.gitignore` en wordt nooit gecommit. `.env.example` laat zien welke variabelen er zijn.

## Hoe het werkt

1. **Bedrijven vinden** (`src/lib/leadscorer/sources/`)
   - Google Places als er een sleutel is, anders (of bij een fout) OpenStreetMap via Overpass. Of upload een CSV met de kolommen `naam, website, plaats, telefoon` (komma of puntkomma).
   - Geen scraping van Google Maps. Elke bron heeft een eigen wachtrij met rate limit en retries bij 429, 5xx en netwerkfouten.
   - Ontdubbelen op domein (`www.` en `http(s)` maken niet uit). Bedrijven zonder website, of met alleen een Facebook- of Instagram-link, krijgen het label "geen website".
2. **Website testen** (`src/lib/leadscorer/scan/`), maximaal 5 sites tegelijk, met timeouts en een nette user agent (`FutureSitesLeadScorer/1.0`).
   - robots.txt wordt eerst gelezen en gerespecteerd. Geblokkeerd betekent: niet scannen en geen score.
   - HTTPS geldig, doorverwijzing van http naar https, viewport, PageSpeed (mobiel: prestatiescore, LCP, CLS), contactformulier (ook op de contactpagina), klikbaar telefoonnummer, CTA-knop boven de vouw, online afspraak- of offertetool, copyrightjaar, title, meta description, Open Graph, verouderde tags en tabellen-layout.
   - Platform via meta generator, headers en bekende paden: WordPress, Wix, Squarespace, Jimdo, Webflow, Framer of onbekend.
   - Een onbereikbare site wordt "niet bereikbaar" met een leesbare reden (DNS, time-out, certificaat, serverfout). De batch loopt gewoon door.
3. **Score** (`src/lib/leadscorer/scoring.ts`): de som van alle geraakte regels, afgekapt op 0 tot 100. Per lead worden de redenen opgeslagen als data, bijvoorbeeld `{ "code": "SLOW_MOBILE", "points": 25, "detail": "prestatiescore 34/100, 6,2 s LCP" }`.
4. **Cache**: een lead wordt binnen 14 dagen (`cacheDagen`) niet opnieuw gescand, behalve met de knop "Opnieuw scannen".

## Scoreregels aanpassen

Alles staat in `scoring.config.json`. Je hoeft geen code te wijzigen.

```json
"SLOW_MOBILE": { "actief": true, "gewicht": 25, "drempel": 50, "label": "...", "uitleg": "..." }
```

- `gewicht`: punten die erbij komen (negatief mag, zoals bij `MODERN_FAST_PLATFORM`).
- `actief`: `false` zet een regel uit.
- `drempel`, `drempelMs`, `maxJarenOud`, `platforms`: instellingen per regel.
- `label` en `uitleg`: de tekst in gewone taal in de UI en de CSV-export.
- `herkenning`: woordenlijsten voor CTA-knoppen, boekingstools en formulierdiensten.

De config wordt bij elke scan opnieuw gelezen. Klik na het aanpassen op **Scores herberekenen** om bestaande leads opnieuw te scoren zonder ze opnieuw te scannen. Een fout in de config geeft een duidelijke melding met de naam van de regel.

| Code | Standaard | Wanneer |
|---|---|---|
| `NO_WEBSITE` | +40 | Geen eigen website |
| `SITE_UNREACHABLE` | +30 | Website laadt niet |
| `NO_SSL` | +15 | Geen geldige HTTPS |
| `NO_HTTPS_REDIRECT` | +5 | http:// gaat niet naar https:// |
| `NO_VIEWPORT` | +20 | Geen viewport meta-tag |
| `SLOW_MOBILE` | +25 | PageSpeed mobiel onder 50 |
| `MEDIOCRE_MOBILE` | +10 | PageSpeed mobiel 50 tot 89 |
| `SLOW_LCP` | +10 | LCP boven 4 s |
| `HIGH_CLS` | +5 | CLS boven 0,25 |
| `NO_CTA` | +15 | Geen CTA-knop boven de vouw |
| `NO_CONTACT_FORM` | +10 | Geen contactformulier |
| `NO_TEL_LINK` | +5 | Geen tel:-link |
| `NO_BOOKING_TOOL` | +5 | Geen online afspraak of offerte-tool |
| `OUTDATED_COPYRIGHT` | +10 | Copyrightjaar ouder dan 2 jaar |
| `NO_TITLE` | +5 | Geen paginatitel |
| `NO_META_DESCRIPTION` | +5 | Geen meta description |
| `NO_OPEN_GRAPH` | +3 | Geen Open Graph |
| `LEGACY_TAGS` | +10 | Flash, frames, font, marquee en dergelijke |
| `TABLE_LAYOUT` | +10 | Opbouw met tabellen |
| `DIY_PLATFORM` | +5 | Wix, Jimdo of Squarespace |
| `MODERN_FAST_PLATFORM` | -50 | Framer of Webflow met PageSpeed 80 of hoger |

## Gemaakte keuzes

- **Losse module.** De bestaande CRM-code was niet beschikbaar in de bouwomgeving. Daarom is de Lead-scorer gebouwd als zelfstandig Next.js-project (App Router, TypeScript, Prisma met SQLite, Tailwind) met een centraal `Lead`-model, zodat het later in het CRM kan worden ingepast. Inpassen: neem het `Lead`-model over (of voeg de velden toe aan je bestaande leads-tabel), kopieer `src/lib/leadscorer/`, de API-routes en de pagina's.
- **Achtergrondtaken** draaien in het Node-proces van Next.js en de voortgang staat in de tabel `ScanJob`. Dat werkt met `npm run dev` en `npm start` op een gewone server, niet op serverless hosting met korte tijdslimieten.
- **CTA boven de vouw** is een heuristiek zonder browser: de eerste 1500 tekens zichtbare tekst in leesvolgorde gelden als "boven de vouw". Instelbaar via `bovenDeVouwTekens`. Een gewone menulink "Contact" telt niet, een knop (button of link met een knop-class) met een CTA-woord wel.
- **robots.txt met serverfout (5xx)** geldt volgens RFC 9309 als "niets toegestaan". De lead wordt dan "niet bereikbaar".
- **Geen website (+40)** komt alleen uit op 40, omdat er verder niets te meten valt. Wil je deze leads hoger in de lijst, verhoog dan het gewicht in de config.
- **Score leeg (–)** bij een site die robots.txt blokkeert of bij een scanfout: er is dan niets eerlijks te beoordelen.
- **Contactpagina**: als de homepage geen formulier of boekingstool heeft, wordt één link met "contact" erin ook bekeken (alleen als robots.txt dat toestaat).
- **Prospectpagina**: de knop staat er, uitgeschakeld met tooltip. De redenen staan als gestructureerde data in `Lead.reasons` klaar voor die tool.

## Projectstructuur

```
scoring.config.json          Scoreregels, gewichten, drempels, woordenlijsten
prisma/schema.prisma         Lead en ScanJob
src/lib/leadscorer/
  sources/                   Google Places, Overpass, CSV
  scan/                      robots.txt, HTML-analyse, platform, PageSpeed, scanSite
  scoring.ts                 Pure scorefunctie
  jobs.ts                    Zoek- en scanopdrachten, cache, voortgang
  store.ts                   Opslaan en ontdubbelen
src/app/lead-scorer/         Lijst en detailpagina
src/app/pijplijn/            Pijplijn per status
src/app/api/                 API-routes
tests/                       Unit tests met HTML-fixtures en een lokale testserver
scripts/proefscan.ts         Proefscan vanaf de command line
```
