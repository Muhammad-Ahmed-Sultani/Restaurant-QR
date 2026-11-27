"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, LoaderCircle, Printer, ScanLine, Search } from "lucide-react";
import { toast } from "sonner";
import { closeBilledTable, findBill, printBill } from "@/app/counter/actions";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { billChanges, closePrompt, parseBillNumber } from "@/lib/bill";
import type { VisitSummary } from "@/lib/counter-board";
import type { BillFailure, BillResult, CounterOrder, CounterState, OpenOrderRef, PrintableBill } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CounterButton, plural } from "./bits";
import { useBillPrinter } from "./use-bill-printer";

// Bills at the counter (SRS K-11, K-12), as few taps as possible:
//   Print bill -> (warning, only if an order is not served yet) -> the print
//   window prints one copy -> when it closes: "Close this table?" Yes / No.
//   Yes closes only if the table still has exactly the orders on the paper;
//   the bill's unserved orders are marked served in the same step. Printing
//   never closes a table by itself; No changes nothing.
// Find bill: scan the receipt barcode (anywhere on the counter screen) or
// type the number, to see any bill of this restaurant and print it again.

const OFFLINE = "Could not reach the server. Check the connection and try again.";
const BLOCKED = "The print window did not open. Allow pop-ups for this site in the browser, then tap Print bill again.";

const summary = (o: CounterOrder) => o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
const toRef = (o: CounterOrder): OpenOrderRef => ({ id: o.id, status: o.status, total: o.total, summary: summary(o) });

type Warning = { visitId: string; tableLabel: string; orders: OpenOrderRef[]; changed: boolean; requestId?: string };
type After = { bill: PrintableBill; server?: { added: OpenOrderRef[]; removed: OpenOrderRef[] } };

export function useBillFlow({
  data,
  tables,
  logo,
  refresh,
  removeRequest,
  toLogin,
}: {
  data: CounterState;
  tables: VisitSummary[];
  logo: { src: string } | null;
  refresh: () => Promise<void> | void;
  removeRequest: (requestId: string) => void;
  toLogin: () => void;
}) {
  // Visits whose bill is being made or printed: one print per tap, a second
  // tap while it runs does nothing.
  const [printing, setPrinting] = useState<ReadonlySet<string>>(() => new Set());
  const printingRef = useRef(new Set<string>());
  const jobVisit = useRef(new Map<string, string>());
  const [warning, setWarning] = useState<Warning | null>(null);
  const [after, setAfter] = useState<After | null>(null);
  const [closing, setClosing] = useState(false);
  const [find, setFind] = useState<{ query: string; auto: boolean } | null>(null);

  const release = useCallback((visitId: string | undefined) => {
    if (!visitId) return;
    printingRef.current.delete(visitId);
    setPrinting(new Set(printingRef.current));
  }, []);

  const printer = useBillPrinter({
    onDone: (job, bill) => {
      release(jobVisit.current.get(job));
      jobVisit.current.delete(job);
      // Only an open table is asked about; a reprint of a closed bill is just a reprint.
      if (bill?.status === "open") setAfter({ bill });
      void refresh(); // catch up at once on anything that happened meanwhile
    },
    onBlocked: (job) => {
      release(jobVisit.current.get(job));
      jobVisit.current.delete(job);
      toast.error(BLOCKED, { duration: 10_000 });
    },
  });

  // Opens the print window inside the tap, then asks the server for the bill.
  const print = useCallback(
    async (visitId: string, tableLabel: string, unserved: OpenOrderRef[], requestId?: string) => {
      if (printingRef.current.has(visitId)) return;
      printingRef.current.add(visitId);
      setPrinting(new Set(printingRef.current));
      const job = printer.open();
      jobVisit.current.set(job, visitId);

      let result: BillResult;
      try {
        result = await printBill({ visitId, unservedOrderIds: unserved.map((o) => o.id), requestId });
      } catch {
        result = { ok: false, code: "error", error: OFFLINE };
      }
      if (result.ok) {
        printer.deliver(job, result.bill, logo);
        if (requestId) removeRequest(requestId);
      } else {
        printer.cancel(job);
        jobVisit.current.delete(job);
        release(visitId);
        if (result.code === "session") toLogin();
        else if (result.code === "unserved") {
          setWarning({ visitId, tableLabel, orders: result.unserved, changed: true, requestId });
        } else toast.error(result.error);
      }
      void refresh();
    },
    [printer, logo, refresh, removeRequest, release, toLogin],
  );

  /** "Print bill" on an open table or its bill request. */
  const printTable = useCallback(
    (visit: VisitSummary, requestId?: string) => {
      const unserved = visit.unserved.map(toRef);
      if (unserved.length > 0) {
        setWarning({ visitId: visit.id, tableLabel: visit.table_label, orders: unserved, changed: false, requestId });
        return;
      }
      void print(visit.id, visit.table_label, [], requestId);
    },
    [print],
  );

  const printForRequest = useCallback(
    (visitId: string, requestId: string) => {
      const visit = tables.find((t) => t.id === visitId);
      if (visit) printTable(visit, requestId);
      else toast.info("This table is no longer open.");
    },
    [tables, printTable],
  );

  async function confirmClose(bill: PrintableBill) {
    if (closing) return; // double tap
    setClosing(true);
    let result: Awaited<ReturnType<typeof closeBilledTable>>;
    try {
      result = await closeBilledTable({ visitId: bill.visit_id, orderIds: bill.order_ids });
    } catch {
      result = { ok: false, code: "error", error: OFFLINE };
    }
    setClosing(false);
    if (result.ok) {
      setAfter(null);
      toast.success(
        `Table ${bill.table_label} closed${result.served ? `, ${plural(result.served, "order")} marked served` : ""}.`,
      );
    } else if (result.code === "bill_changed") {
      setAfter({ bill, server: { added: result.added, removed: result.removed } });
    } else if (result.code === "session") {
      toLogin();
    } else if (result.code === "conflict") {
      setAfter(null);
      toast.info(result.error);
    } else {
      toast.error(result.error);
    }
    void refresh();
  }

  function printAgain(bill: PrintableBill) {
    setAfter(null);
    const visit = tables.find((t) => t.id === bill.visit_id);
    if (visit) printTable(visit);
    else toast.info(`Table ${bill.table_label} is no longer open.`);
  }

  // Keyboard-style barcode scanner: it types the receipt's "B-123" very fast
  // and presses Enter. Caught anywhere on the counter screen (not while typing
  // in a box), so a scan opens the bill with no tap.
  useEffect(() => {
    let buffer = "";
    let last = 0;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]") || event.ctrlKey || event.metaKey || event.altKey) return;
      const now = performance.now();
      if (now - last > 80) buffer = "";
      last = now;
      if (event.key === "Enter") {
        if (/^b/i.test(buffer) && parseBillNumber(buffer) !== null) {
          event.preventDefault();
          setFind({ query: buffer, auto: true });
        }
        buffer = "";
      } else if (event.key.length === 1) {
        buffer += event.key;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Live view of the printed table for "Close this table?".
  const afterVisitOpen = after ? data.visits.some((v) => v.id === after.bill.visit_id) : false;
  const afterOrders = after && afterVisitOpen ? data.orders.filter((o) => o.visit_id === after.bill.visit_id) : null;
  const prompt = after ? closePrompt({ orderIds: after.bill.order_ids }, afterOrders) : null;
  const liveChanges = after && afterOrders ? billChanges(after.bill.order_ids, afterOrders) : null;
  const changes = after?.server ?? (liveChanges ? { added: liveChanges.added.map(toRef), removed: liveChanges.removed.map(toRef) } : null);
  const symbol = data.restaurant.currency_symbol;

  const dialogs = (
    <>
      <UnservedWarning
        warning={warning}
        symbol={symbol}
        onBack={() => setWarning(null)}
        onPrint={(w) => {
          setWarning(null);
          void print(w.visitId, w.tableLabel, w.orders, w.requestId);
        }}
      />
      <AfterPrintDialog
        after={after}
        prompt={after?.server ? { kind: "changed", added: after.server.added.length, removed: after.server.removed.length } : prompt}
        changes={changes}
        symbol={symbol}
        closing={closing}
        onYes={(bill) => void confirmClose(bill)}
        onNo={() => setAfter(null)}
        onPrintAgain={printAgain}
      />
      <FindBillDialog
        state={find}
        symbol={symbol}
        printing={printing}
        onClose={() => setFind(null)}
        onPrint={(bill) => {
          setFind(null);
          if (bill.status === "open" && bill.unserved.length > 0) {
            setWarning({ visitId: bill.visit_id, tableLabel: bill.table_label, orders: bill.unserved, changed: false });
          } else {
            void print(bill.visit_id, bill.table_label, bill.unserved);
          }
        }}
        onSession={toLogin}
      />
    </>
  );

  return { printing, printTable, printForRequest, openFind: () => setFind({ query: "", auto: false }), dialogs };
}

// --- dialogs -------------------------------------------------------------------------------

function CounterDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
  wide?: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        className={cn(
          "counter max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-2xl bg-(--surface) p-6 text-(--ink) ring-(--line) data-[size=default]:max-w-[calc(100%-2rem)]",
          wide ? "data-[size=default]:sm:max-w-xl" : "data-[size=default]:sm:max-w-lg",
        )}
      >
        <div className="space-y-2">
          <AlertDialogTitle className="text-[1.6rem] leading-tight font-bold">{title}</AlertDialogTitle>
          {description && (
            <AlertDialogDescription className="text-[17px] leading-relaxed text-(--ink-soft)">{description}</AlertDialogDescription>
          )}
        </div>
        {children}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">{actions}</div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function OrderList({ orders, symbol, label }: { orders: OpenOrderRef[]; symbol: string; label?: (o: OpenOrderRef) => string }) {
  return (
    <ul className="divide-y divide-(--line) rounded-xl border border-(--line) text-base">
      {orders.map((order) => (
        <li key={order.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
          <span className="min-w-0">
            <span className="block font-semibold">
              {label ? label(order) : order.status === "pending" ? "New, not accepted" : "In progress"}
              {order.ref_no ? <span className="font-normal text-(--ink-soft)"> O-{order.ref_no}</span> : null}
            </span>
            {order.summary && <span className="block break-words text-(--ink-soft)">{order.summary}</span>}
          </span>
          <span className="font-counter-tight shrink-0 text-lg font-semibold">{formatPrice(symbol, order.total)}</span>
        </li>
      ))}
    </ul>
  );
}

// Keeps the last value on screen while a dialog animates closed.
function useShown<T>(value: T | null): T | null {
  const [shown, setShown] = useState(value);
  if (value && value !== shown) setShown(value);
  return value ?? shown;
}

function UnservedWarning({
  warning,
  symbol,
  onBack,
  onPrint,
}: {
  warning: Warning | null;
  symbol: string;
  onBack: () => void;
  onPrint: (warning: Warning) => void;
}) {
  const shown = useShown(warning);
  const count = shown?.orders.length ?? 0;
  return (
    <CounterDialog
      open={warning !== null}
      onOpenChange={(open) => !open && onBack()}
      title={shown ? `Table ${shown.tableLabel} has ${plural(count, "order")} not served yet` : ""}
      description={`The bill will include ${count === 1 ? "this order" : "these orders"}. Print it anyway?`}
      actions={
        <>
          <CounterButton variant="outline" autoFocus onClick={onBack}>
            Back
          </CounterButton>
          <CounterButton onClick={() => warning && onPrint(warning)}>
            <Printer aria-hidden />
            Print bill
          </CounterButton>
        </>
      }
    >
      {shown?.changed && (
        <p role="alert" className="rounded-xl bg-(--note) px-4 py-3 text-base font-semibold text-(--note-ink)">
          The list changed while you were deciding. Check it again before printing.
        </p>
      )}
      {shown && <OrderList orders={shown.orders} symbol={symbol} />}
    </CounterDialog>
  );
}

function AfterPrintDialog({
  after,
  prompt,
  changes,
  symbol,
  closing,
  onYes,
  onNo,
  onPrintAgain,
}: {
  after: After | null;
  prompt: ReturnType<typeof closePrompt> | null;
  changes: { added: OpenOrderRef[]; removed: OpenOrderRef[] } | null;
  symbol: string;
  closing: boolean;
  onYes: (bill: PrintableBill) => void;
  onNo: () => void;
  onPrintAgain: (bill: PrintableBill) => void;
}) {
  const shown = useShown(after);
  const bill = shown?.bill;
  const open = after !== null;
  if (!bill || !prompt) return <CounterDialog open={false} onOpenChange={() => {}} title="" actions={null} />;

  if (prompt.kind === "closed") {
    return (
      <CounterDialog
        open={open}
        onOpenChange={(o) => !o && onNo()}
        title={`Table ${bill.table_label} is already closed`}
        description="It was closed on another screen. Nothing else to do."
        actions={<CounterButton autoFocus onClick={onNo}>OK</CounterButton>}
      />
    );
  }

  if (prompt.kind === "changed") {
    const added = changes?.added ?? [];
    const removed = changes?.removed ?? [];
    return (
      <CounterDialog
        open={open}
        onOpenChange={(o) => !o && onNo()}
        wide
        title={`Table ${bill.table_label} changed after the bill was printed`}
        description="The printed bill is out of date, so the table was not closed. Print the bill again to include the change."
        actions={
          <>
            <CounterButton variant="outline" autoFocus onClick={onNo}>
              Not now
            </CounterButton>
            <CounterButton onClick={() => onPrintAgain(bill)}>
              <Printer aria-hidden />
              Print again
            </CounterButton>
          </>
        }
      >
        {added.length > 0 && <OrderList orders={added} symbol={symbol} label={() => "New order"} />}
        {removed.length > 0 && (
          <OrderList orders={removed} symbol={symbol} label={(o) => (o.status === "rejected" ? "Rejected since" : "Cancelled since")} />
        )}
      </CounterDialog>
    );
  }

  const serve = prompt.markServed;
  return (
    <CounterDialog
      open={open}
      onOpenChange={(o) => !o && onNo()}
      title="Close this table?"
      description={
        serve > 0 ? (
          <>
            Bill B-{bill.ref_no} for table {bill.table_label} included {plural(serve, "order")} not served yet.{" "}
            <strong className="font-semibold text-(--ink)">
              Yes marks {serve === 1 ? "it" : `those ${serve}`} served and closes the table, so sales match the printed bill.
            </strong>
          </>
        ) : (
          <>
            Bill B-{bill.ref_no} for table {bill.table_label} was printed: {formatPrice(symbol, bill.total)}. The table then
            starts fresh for the next guests.
          </>
        )
      }
      actions={
        <>
          <CounterButton variant="outline" autoFocus onClick={onNo}>
            No, keep open
          </CounterButton>
          <CounterButton pending={closing} pendingLabel="Closing" onClick={() => onYes(bill)}>
            <CircleCheck aria-hidden />
            {serve > 0 ? "Yes, mark served and close" : "Yes, close table"}
          </CounterButton>
        </>
      }
    />
  );
}

function FindBillDialog({
  state,
  symbol,
  printing,
  onClose,
  onPrint,
  onSession,
}: {
  state: { query: string; auto: boolean } | null;
  symbol: string;
  printing: ReadonlySet<string>;
  onClose: () => void;
  onPrint: (bill: PrintableBill) => void;
  onSession: () => void;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ bill: PrintableBill } | { error: string } | null>(null);
  const [opened, setOpened] = useState<typeof state>(null);
  const sequence = useRef(0);

  const search = useCallback(
    async (text: string) => {
      const mine = ++sequence.current;
      if (parseBillNumber(text) === null) {
        setResult({ error: "Enter a bill number like B-123 or 123." });
        return;
      }
      setBusy(true);
      let found: BillResult;
      try {
        found = await findBill({ query: text });
      } catch {
        found = { ok: false, code: "error", error: OFFLINE };
      }
      if (mine !== sequence.current) return;
      setBusy(false);
      if (found.ok) setResult({ bill: found.bill });
      else if (found.code === "session") onSession();
      else setResult({ error: (found as BillFailure).error });
    },
    [onSession],
  );

  // A new opening (button or scan): reset, and search at once after a scan.
  if (state !== opened) {
    setOpened(state);
    if (state) {
      setQuery(state.query.trim());
      setResult(null);
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!state?.auto) return;
    const timer = window.setTimeout(() => void search(state.query), 0);
    return () => window.clearTimeout(timer);
  }, [state, search]);

  const bill = result && "bill" in result ? result.bill : null;

  return (
    <CounterDialog
      open={state !== null}
      onOpenChange={(o) => !o && onClose()}
      wide
      title="Find bill"
      description={
        <span className="flex items-center gap-2">
          <ScanLine className="size-5 shrink-0" aria-hidden />
          Scan the barcode on the receipt, or type the bill number.
        </span>
      }
      actions={
        <>
          <CounterButton variant="outline" onClick={onClose}>
            Close
          </CounterButton>
          {bill && (
            <CounterButton pending={printing.has(bill.visit_id)} pendingLabel="Printing" onClick={() => onPrint(bill)}>
              <Printer aria-hidden />
              Print bill
            </CounterButton>
          )}
        </>
      }
    >
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void search(query);
        }}
      >
        <label htmlFor="find-bill" className="sr-only">
          Bill number
        </label>
        <input
          id="find-bill"
          autoFocus
          autoComplete="off"
          inputMode="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="B-123"
          className="h-12 min-w-0 flex-1 rounded-xl border-2 border-(--line-strong) bg-(--surface) px-4 text-lg font-semibold outline-none focus-visible:border-(--ink)"
        />
        <CounterButton type="submit" pending={busy} pendingLabel="Finding" className="px-5">
          <Search aria-hidden />
          Find
        </CounterButton>
      </form>

      {result && "error" in result && (
        <p role="alert" className="rounded-xl bg-(--note) px-4 py-3 text-base font-semibold text-(--note-ink)">
          {result.error}
        </p>
      )}

      {bill && (
        <section aria-label={`Bill B-${bill.ref_no}`} className="rounded-xl border border-(--line)">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-(--line) px-4 py-3">
            <p className="text-xl font-bold">
              Bill B-{bill.ref_no} <span className="font-semibold text-(--ink-soft)">table {bill.table_label}</span>
            </p>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[14px] font-semibold",
                bill.status === "open" ? "bg-(--new) text-white" : "bg-(--board) text-(--ink-soft)",
              )}
            >
              {bill.status === "open" ? "Table open" : "Closed"}
            </span>
          </div>
          {bill.lines.length === 0 ? (
            <p className="px-4 py-4 text-(--ink-soft)">No items on this bill.</p>
          ) : (
            <ul className="max-h-[38dvh] divide-y divide-(--line) overflow-y-auto px-4 text-base">
              {bill.lines.map((line) => (
                <li key={`${line.name}-${line.price}`} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">
                    <span className="font-counter-tight mr-2 font-bold">{line.quantity}×</span>
                    {line.name}
                  </span>
                  <span className="font-counter-tight shrink-0 font-semibold">{formatPrice(symbol, line.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-baseline justify-between border-t-2 border-(--ink) px-4 py-3">
            <span className="font-semibold">Total</span>
            <span className="font-counter-tight text-2xl font-bold">{formatPrice(symbol, bill.total)}</span>
          </div>
          {bill.status === "open" && bill.unserved.length > 0 && (
            <p className="border-t border-(--line) px-4 py-2.5 text-[15px] text-(--ink-soft)">
              {plural(bill.unserved.length, "order")} not served yet.
            </p>
          )}
        </section>
      )}
      {busy && !bill && (
        <p className="flex items-center gap-2 text-(--ink-soft)">
          <LoaderCircle className="size-5 animate-spin" aria-hidden />
          Looking for the bill…
        </p>
      )}
    </CounterDialog>
  );
}
