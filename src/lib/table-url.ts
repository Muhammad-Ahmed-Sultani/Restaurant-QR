import { getPublicEnv } from "@/lib/env";

// The address a table's QR code opens: {NEXT_PUBLIC_APP_URL}/t/{token}.
export function customerUrl(token: string): string {
  return `${getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/t/${token}`;
}

// Natural order for labels like T1, T2, T10 (not T1, T10, T2).
export function compareLabels(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

// The digital bill a receipt's QR code opens: {NEXT_PUBLIC_APP_URL}/b/{token}.
export function billUrl(token: string): string {
  return `${getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/b/${token}`;
}
