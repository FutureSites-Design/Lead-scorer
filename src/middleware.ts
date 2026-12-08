import { NextResponse, type NextRequest } from "next/server";

/**
 * Optionele beveiliging met een wachtwoord (handig online, bijvoorbeeld op Vercel).
 * Zet SNELSCAN_WACHTWOORD in de omgeving. Gebruikersnaam mag alles zijn.
 * Zonder die variabele is er geen wachtwoord nodig (lokaal gebruik).
 */
export function middleware(req: NextRequest) {
  const wachtwoord = process.env.SNELSCAN_WACHTWOORD;
  if (!wachtwoord) return NextResponse.next();
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Basic ")) {
    try {
      const [, pass] = atob(auth.slice(6)).split(/:(.*)/s);
      if (pass === wachtwoord) return NextResponse.next();
    } catch {
      /* ongeldige header */
    }
  }
  return new NextResponse("Wachtwoord nodig", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="FutureSites Snelscan", charset="UTF-8"' } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
