import { randomBytes } from "node:crypto";

// Random, unguessable, URL-safe token for table QR codes (SRS section 3).
// 12 random bytes -> 16 base64url characters (A-Z a-z 0-9 - _).
export function generateQrToken(): string {
  return randomBytes(12).toString("base64url");
}
