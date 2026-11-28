import { Suspense } from "react";
import { brandView } from "@/brands";
import { CustomerApp } from "@/components/customer/customer-app";
import { InvalidQr, MenuSkeleton } from "@/components/customer/states";
import { getMenu, resolveTable } from "@/lib/customer/server";

// Customer app (SRS C-01 ... C-14). Logo, colours and fonts come from the
// restaurant's brand folder (src/brands), selected by its slug. The first menu view is rendered on
// the server; the skeleton streams first while the token and menu are read.
// ?visit=done (set by the page once this tab's visit ended, SRS 8.1) renders
// the thank-you straight away, so a refresh or Back never flashes the menu.
type Params = Promise<{ token: string }>;
type SearchParams = Promise<{ visit?: string | string[] }>;

export default function CustomerPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<MenuSkeleton />}>
      <CustomerEntry params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CustomerEntry({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ token }, { visit }] = await Promise.all([params, searchParams]);
  const table = await resolveTable(token);
  if (!table) return <InvalidQr />;
  const menu = await getMenu(table);
  return (
    <CustomerApp
      token={token}
      initialMenu={menu}
      brand={brandView(table.restaurant.slug)}
      initialScreen={visit === "done" ? "thanks" : "order"}
    />
  );
}
