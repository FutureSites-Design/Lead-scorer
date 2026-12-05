import { NextResponse } from "next/server";
import { startSearchJob } from "@/lib/leadscorer/jobs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const industry = String(body.industry ?? "").trim();
  const city = String(body.city ?? "").trim();
  const maxResults = Math.min(60, Math.max(1, Number(body.maxResults) || 20));
  const source = ["google_places", "openstreetmap"].includes(body.source) ? body.source : "auto";
  if (!industry || !city) return NextResponse.json({ error: "Vul een branche en een plaats in." }, { status: 400 });
  const jobId = await startSearchJob({ industry, city, maxResults, source });
  return NextResponse.json({ jobId });
}
