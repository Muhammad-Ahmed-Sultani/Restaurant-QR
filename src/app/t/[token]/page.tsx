import { Suspense } from "react";
import { brandView } from "@/brands";
import { CustomerApp } from "@/components/customer/customer-app";
import { InvalidQr, MenuSkeleton } from "@/components/customer/states";
import { getMenu, resolveTable } from "@/lib/customer/server";

// Customer app (SRS C-01 ... C-12). Logo, colours and fonts come from the
// restaurant's brand folder (src/brands), selected by its slug. The first menu view is rendered on
// the server; the skeleton streams first while the token and menu are read.
type Params = Promise<{ token: string }>;

export default function CustomerPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<MenuSkeleton />}>
      <CustomerEntry params={params} />
    </Suspense>
  );
}

async function CustomerEntry({ params }: { params: Params }) {
  const { token } = await params;
  const table = await resolveTable(token);
  if (!table) return <InvalidQr />;
  const menu = await getMenu(table);
  return <CustomerApp token={token} initialMenu={menu} brand={brandView(table.restaurant.slug)} />;
}
