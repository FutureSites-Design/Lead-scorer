import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isLeadStatus } from "@/lib/leads/constants";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id } });
  return lead ? NextResponse.json(lead) : NextResponse.json({ error: "Lead niet gevonden" }, { status: 404 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const data: { status?: string; inPipeline?: boolean; notes?: string } = {};
  if (body.status !== undefined) {
    if (!isLeadStatus(body.status)) return NextResponse.json({ error: "Onbekende status" }, { status: 400 });
    data.status = body.status;
  }
  if (typeof body.inPipeline === "boolean") data.inPipeline = body.inPipeline;
  if (typeof body.notes === "string") data.notes = body.notes.slice(0, 5000);
  try {
    return NextResponse.json(await prisma.lead.update({ where: { id }, data }));
  } catch {
    return NextResponse.json({ error: "Lead niet gevonden" }, { status: 404 });
  }
}
