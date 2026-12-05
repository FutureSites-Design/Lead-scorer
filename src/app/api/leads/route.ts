import { NextResponse } from "next/server";
import { explainReasons, filterOptions, filtersFromParams, findLeads, leadsToCsv } from "@/lib/leads/query";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const leads = await findLeads(filtersFromParams(params));
  if (params.get("format") === "csv") {
    return new NextResponse(leadsToCsv(leads), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }
  return NextResponse.json({
    leads: leads.map(({ scanData: _s, ...l }) => ({ ...l, reasons: explainReasons(l.reasons) })),
    options: await filterOptions(),
  });
}
