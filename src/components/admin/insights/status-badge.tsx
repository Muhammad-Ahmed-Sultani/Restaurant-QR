import { Badge } from "@/components/ui/badge";
import { BILL_STATUS_LABEL, type BillStatus } from "@/lib/insights";

export function StatusBadge({ status }: { status: BillStatus }) {
  const variant = status === "completed" ? "secondary" : status === "open" ? "outline" : "destructive";
  return <Badge variant={variant}>{BILL_STATUS_LABEL[status]}</Badge>;
}
