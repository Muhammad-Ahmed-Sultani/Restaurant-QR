import { z } from "zod";
import { json, notFound, serverError } from "@/lib/customer/http";
import { getVisitBill, resolveTable } from "@/lib/customer/server";
import type { VisitBillResponse } from "@/lib/customer/types";

// GET /api/t/{token}/bill?visit={visitId} (SRS C-13): the printed bill of a
// visit of this table that the phone remembers being part of, also after the
// table closed. A new group's phone has no remembered visit, so it never sees
// a previous group's bill; another table's visit id gives { bill: null }.
export async function GET(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    const visit = z.uuid().safeParse(new URL(request.url).searchParams.get("visit"));
    if (!visit.success) return json<VisitBillResponse>({ bill: null });
    return json<VisitBillResponse>({ bill: await getVisitBill(table, visit.data) });
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
