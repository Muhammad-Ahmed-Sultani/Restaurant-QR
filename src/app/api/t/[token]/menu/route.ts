import { json, notFound, serverError } from "@/lib/customer/http";
import { getMenu, resolveTable } from "@/lib/customer/server";

// GET /api/t/{token}/menu: branding, public settings, table label and the menu.
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    return json(await getMenu(table));
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
