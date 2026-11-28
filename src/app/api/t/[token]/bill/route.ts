import { z } from "zod";
import { json, notFound, serverError } from "@/lib/customer/http";
import { getVisitEnd, resolveTable } from "@/lib/customer/server";
import type { VisitEndResponse } from "@/lib/customer/types";

// GET /api/t/{token}/bill?visit={visitId} (SRS 8.1, C-13): how a visit of
// this table that the phone remembers being part of ended: closed or not, its
// printed bill and whether anything was served. A new group's phone has no
// remembered visit, so it never asks about a previous group's; another
// table's visit id gives { found: false }.
const NOT_FOUND: VisitEndResponse = { found: false, closed: false, bill: null, served: false };

export async function GET(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    const visit = z.uuid().safeParse(new URL(request.url).searchParams.get("visit"));
    if (!visit.success) return json<VisitEndResponse>(NOT_FOUND);
    return json<VisitEndResponse>(await getVisitEnd(table, visit.data));
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
