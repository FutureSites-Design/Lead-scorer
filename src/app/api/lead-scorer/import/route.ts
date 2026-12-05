import { NextResponse } from "next/server";
import { startCsvJob } from "@/lib/leadscorer/jobs";
import { parseCompaniesCsv } from "@/lib/leadscorer/sources/csv";

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Kies een CSV-bestand." }, { status: 400 });
  if (file.size > 5_000_000) return NextResponse.json({ error: "Bestand is groter dan 5 MB." }, { status: 400 });
  const industry = String(form.get("industry") ?? "").trim() || null;
  let parsed;
  try {
    parsed = parseCompaniesCsv(await file.text());
  } catch (err) {
    return NextResponse.json({ error: `CSV kon niet worden gelezen: ${(err as Error).message}` }, { status: 400 });
  }
  if (!parsed.companies.length) return NextResponse.json({ error: parsed.errors[0] ?? "Geen bedrijven gevonden in de CSV." }, { status: 400 });
  const jobId = await startCsvJob(parsed.companies, industry);
  return NextResponse.json({ jobId, errors: parsed.errors });
}
