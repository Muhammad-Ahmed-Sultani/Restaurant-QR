"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getOwnerForAction, SESSION_ERROR } from "@/lib/admin-context";
import { InsightsError, loadBill, type BillDetail } from "@/lib/insights-data";

// Bill detail for the Insights bills list. Owner only; the database function
// checks the owner again and only returns this restaurant's bills.
export async function getBillDetail(visitId: unknown): Promise<ActionResult<{ bill: BillDetail }>> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const id = z.uuid().safeParse(visitId);
  if (!id.success) return fail("That bill could not be found.");

  try {
    const bill = await loadBill(owner.supabase, id.data);
    if (!bill) return fail("That bill could not be found.");
    return { ok: true, bill };
  } catch (error) {
    if (error instanceof InsightsError && error.code === "disabled") return fail("Insights is switched off in Settings.");
    if (error instanceof InsightsError && error.code === "not_allowed") return fail(SESSION_ERROR);
    console.error(error);
    return fail("The bill could not be loaded. Please try again.");
  }
}
