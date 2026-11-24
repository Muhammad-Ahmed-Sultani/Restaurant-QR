import Link from "next/link";
import { QrCode as QrIcon } from "lucide-react";
import { BrandMark } from "@/components/admin/brand-mark";
import { EmptyState, PageHeader } from "@/components/admin/page-header";
import { QrCode } from "@/components/admin/qr-code";
import { buttonVariants } from "@/components/ui/button";
import { getAdminContext } from "@/lib/admin-context";
import { compareLabels, customerUrl } from "@/lib/table-url";
import { PrintButton } from "./print-button";

const CARDS_PER_SHEET = 6; // 2 columns x 3 rows on A4

export default async function AdminPrintQrPage() {
  const { supabase, restaurant } = await getAdminContext();
  const { data, error } = await supabase
    .from("tables")
    .select("id, label, qr_token")
    .eq("is_active", true);
  if (error) throw new Error("Could not load the tables.");
  const tables = [...data].sort((a, b) => compareLabels(a.label, b.label));

  const sheets: (typeof tables)[] = [];
  for (let i = 0; i < tables.length; i += CARDS_PER_SHEET) sheets.push(tables.slice(i, i + CARDS_PER_SHEET));

  return (
    <div className="space-y-6 print:space-y-0">
      {/* A4 with no browser margin: the sheets below set their own padding. */}
      <style>{"@page { size: A4; margin: 0; }"}</style>

      <div className="print:hidden">
        <PageHeader
          title="Print QR sheet"
          description={`One card per active table, six to an A4 page (${tables.length} ${tables.length === 1 ? "table" : "tables"}). In the print dialog, choose A4 and turn off headers and footers.`}
          actions={tables.length > 0 ? <PrintButton /> : undefined}
        />
      </div>

      {tables.length === 0 ? (
        <div className="print:hidden">
          <EmptyState
            icon={<QrIcon className="size-5" aria-hidden />}
            title="No active tables to print"
            description="Add a table, or activate an existing one, and its card will appear here."
          >
            <Link href="/admin/tables" className={buttonVariants({ className: "h-11 px-4" })}>
              Go to tables
            </Link>
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto pb-4 print:overflow-visible print:pb-0">
          <div className="mx-auto flex w-[210mm] flex-col gap-6 print:block print:gap-0">
            {sheets.map((sheet, index) => (
              <section
                key={index}
                aria-label={`Page ${index + 1}`}
                className="grid h-[297mm] w-[210mm] grid-cols-2 grid-rows-3 gap-[6mm] bg-white p-[12mm] text-black shadow-md ring-1 ring-black/5 print:break-after-page print:shadow-none print:ring-0 print:last:break-after-auto"
              >
                {sheet.map((table) => {
                  const url = customerUrl(table.qr_token);
                  return (
                    <article
                      key={table.id}
                      className="flex flex-col items-center justify-between overflow-hidden rounded-[4mm] border-[0.4mm] border-black/70 px-[5mm] py-[5mm] text-center break-inside-avoid"
                    >
                      <div className="flex items-center gap-[3mm]">
                        {restaurant.logo_url && (
                          <BrandMark name={restaurant.name} logoUrl={restaurant.logo_url} className="size-[11mm] rounded-[2mm]" />
                        )}
                        <p className="max-w-[60mm] truncate text-[5mm] font-semibold leading-tight">{restaurant.name}</p>
                      </div>
                      <p className="text-[11mm] font-bold leading-none">Table {table.label}</p>
                      <QrCode value={url} label={`QR code for table ${table.label}`} className="size-[42mm]" />
                      <p className="text-[4.5mm] font-medium tracking-wide">Scan to order</p>
                    </article>
                  );
                })}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
