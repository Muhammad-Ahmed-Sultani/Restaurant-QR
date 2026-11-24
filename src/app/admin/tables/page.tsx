import Link from "next/link";
import { Printer, QrCode as QrIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/admin/page-header";
import { QrCode } from "@/components/admin/qr-code";
import { buttonVariants } from "@/components/ui/button";
import { getAdminContext } from "@/lib/admin-context";
import { compareLabels, customerUrl } from "@/lib/table-url";
import { AddTableForm } from "./add-table-form";
import { TableCard } from "./table-card";

export default async function AdminTablesPage() {
  const { supabase } = await getAdminContext();
  const { data, error } = await supabase.from("tables").select("id, label, qr_token, is_active");
  if (error) throw new Error("Could not load the tables.");
  const tables = [...data].sort((a, b) => compareLabels(a.label, b.label));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tables"
        description="Every table has its own QR code. Print the sheet and place one on each table."
        actions={
          <Link href="/admin/tables/print" className={buttonVariants({ variant: "outline", className: "h-11 gap-2 px-4" })}>
            <Printer aria-hidden />
            Print QR sheet
          </Link>
        }
      />

      <AddTableForm />

      {tables.length === 0 ? (
        <EmptyState
          icon={<QrIcon className="size-5" aria-hidden />}
          title="No tables yet"
          description="Add your first table above, for example T1. Its QR code appears here straight away."
        />
      ) : (
        <ul className="grid gap-4 min-[1200px]:grid-cols-2">
          {tables.map((table) => {
            const url = customerUrl(table.qr_token);
            return (
              <li key={table.id}>
                <TableCard
                  table={{ id: table.id, label: table.label, is_active: table.is_active }}
                  url={url}
                  qr={<QrCode value={url} label={`QR code for table ${table.label}`} className="size-full" />}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
