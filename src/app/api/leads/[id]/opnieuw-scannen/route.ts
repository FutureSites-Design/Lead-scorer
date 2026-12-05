import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { startRescanJob } from "@/lib/leadscorer/jobs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await prisma.lead.findUnique({ where: { id }, select: { id: true } })))
    return NextResponse.json({ error: "Lead niet gevonden" }, { status: 404 });
  return NextResponse.json({ jobId: await startRescanJob([id]) });
}
