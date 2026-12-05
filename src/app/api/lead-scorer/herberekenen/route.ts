import { NextResponse } from "next/server";
import { rescoreAll } from "@/lib/leadscorer/jobs";

export async function POST() {
  try {
    const count = await rescoreAll();
    return NextResponse.json({ count });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
