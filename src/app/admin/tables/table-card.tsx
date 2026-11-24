"use client";

import { useOptimistic, type ReactNode } from "react";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useAction } from "@/components/admin/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { deleteTable, regenerateTableToken, setTableActive } from "./actions";

export function TableCard({
  table,
  url,
  qr,
}: {
  table: { id: string; label: string; is_active: boolean };
  url: string;
  qr: ReactNode;
}) {
  const { pending, run } = useAction();
  const [active, setActive] = useOptimistic(table.is_active);
  const switchId = `active-${table.id}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
      return;
    } catch {
      // Clipboard API blocked (insecure page or embedded browser): try the old way.
    }
    const field = document.createElement("textarea");
    field.value = url;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (copied) toast.success("Link copied");
    else toast.error("Could not copy. Select the link and copy it manually.");
  }

  return (
    <Card className={active ? undefined : "bg-muted/40"}>
      <CardContent className="flex flex-col gap-4 sm:flex-row">
        <div
          className={`size-36 shrink-0 self-center overflow-hidden rounded-xl border bg-white p-1 sm:self-start ${active ? "" : "opacity-50"}`}
        >
          {qr}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate text-xl font-semibold">Table {table.label}</h2>
            <Badge variant={active ? "secondary" : "outline"}>{active ? "Active" : "Inactive"}</Badge>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Customer link</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-2.5 py-2.5 text-xs" title={url}>
                {url}
              </code>
              <Button type="button" variant="outline" className="h-11 gap-2 px-3" onClick={() => void copy()}>
                <Copy aria-hidden />
                Copy
                <span className="sr-only"> link for table {table.label}</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <label
              htmlFor={switchId}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm hover:bg-muted"
            >
              <Switch
                id={switchId}
                checked={active}
                onCheckedChange={(next) =>
                  run(
                    async () => {
                      setActive(next);
                      return setTableActive({ id: table.id, is_active: next });
                    },
                    { success: next ? `Table ${table.label} activated` : `Table ${table.label} deactivated` },
                  )
                }
              />
              Active
            </label>

            <ConfirmDialog
              trigger={
                <Button variant="ghost" className="h-11 gap-2 px-3" disabled={pending}>
                  <RefreshCw aria-hidden />
                  New QR code
                  <span className="sr-only"> for table {table.label}</span>
                </Button>
              }
              title={`Create a new QR code for ${table.label}?`}
              description="The old QR code stops working immediately. Any printed copy on the table will show an invalid code until you print and replace it."
              confirmLabel="Regenerate"
              onConfirm={() =>
                run(() => regenerateTableToken({ id: table.id }), { success: "New QR code created" })
              }
            />

            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="icon" className="size-11 text-destructive hover:text-destructive">
                  <Trash2 aria-hidden />
                  <span className="sr-only">Delete table {table.label}</span>
                </Button>
              }
              title={`Delete table ${table.label}?`}
              description="This removes the table and its QR code. Tables that have already served customers cannot be deleted. Deactivate them instead."
              confirmLabel="Delete table"
              onConfirm={() => run(() => deleteTable({ id: table.id }), { success: "Table deleted" })}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
