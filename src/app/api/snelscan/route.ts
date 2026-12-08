import { NextResponse } from "next/server";
import { quickScore } from "@/lib/leadscorer/quickscore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Een scan met PageSpeed duurt soms ruim een minuut.
export const maxDuration = 120;

/** Scoort een website. Body: { "url": "voorbeeld.nl", "pagespeed": true } */
export async function POST(req: Request) {
  let body: { url?: unknown; pagespeed?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldige aanvraag" }, { status: 400 });
  }
  const url = typeof body.url === "string" ? body.url.trim().slice(0, 500) : "";
  if (!url) return NextResponse.json({ error: "Geen website opgegeven" }, { status: 400 });
  try {
    const result = await quickScore(url, { pagespeed: body.pagespeed !== false });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
