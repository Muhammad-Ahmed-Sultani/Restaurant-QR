import { loadCounterState } from "@/lib/counter/operations";
import { getCounterStaff } from "@/lib/counter/session";

// GET /api/counter/state: everything the counter dashboard shows, read with the
// staff session (RLS). A Route Handler rather than a Server Action because the
// dashboard polls it, and Server Actions are dispatched one at a time.
// 401 = no staff session: the dashboard sends the user to /login.
export async function GET() {
  const noStore = { "Cache-Control": "no-store" };
  try {
    const staff = await getCounterStaff();
    if (!staff) return Response.json({ error: "Not signed in." }, { status: 401, headers: noStore });
    const state = await loadCounterState(staff.supabase, staff.restaurantId, new Date());
    return Response.json(state, { headers: noStore });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Could not load the orders." }, { status: 500, headers: noStore });
  }
}
