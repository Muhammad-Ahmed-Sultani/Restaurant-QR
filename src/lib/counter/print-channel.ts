// Messages between the counter and its print window (SRS K-11), on the
// same-origin BroadcastChannel "counter-print". Types only + the channel name.
//
// Why a separate window: printing from the counter page itself (or from a
// frame inside it) pauses the whole page while the browser's print dialog is
// open: no alarms, no countdowns, no live updates. A window opened with
// "noopener" runs on its own, so the counter keeps ringing and updating.
//   window -> counter  { type: "ready", job }   window is open, send the bill
//   counter -> window  { type: "bill", job, bill, logo }
//   counter -> window  { type: "cancel", job }  nothing to print after all
//   window -> counter  { type: "done", job }    print dialog closed (printed or not)
import type { PrintableBill } from "./types";

export const PRINT_CHANNEL = "counter-print";

export type PrintMessage =
  | { type: "ready"; job: string }
  | { type: "bill"; job: string; bill: PrintableBill; logo: { src: string } | null }
  | { type: "cancel"; job: string }
  | { type: "done"; job: string };
