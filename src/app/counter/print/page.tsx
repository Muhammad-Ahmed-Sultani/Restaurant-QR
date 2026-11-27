import type { Metadata } from "next";
import { PrintWindow } from "@/components/counter/print-window";

// The counter's print window (SRS K-11). Opened by the counter for one bill;
// it receives the bill over a BroadcastChannel, prints it and closes itself.
// src/proxy.ts only lets counter and owner sessions open it.
export const metadata: Metadata = { title: "Printing bill" };

export default function PrintPage() {
  return <PrintWindow />;
}
