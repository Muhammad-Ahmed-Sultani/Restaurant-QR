import "server-only";
import type { ApiError } from "./types";

// Every customer API response is private and live: never cached anywhere.
export function json<T>(body: T, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function jsonError(status: number, error: string, extra?: Omit<ApiError, "error">): Response {
  return json<ApiError>({ error, ...extra }, status);
}

// Generic on purpose: an unknown, inactive or malformed token all look the same.
export const notFound = () => jsonError(404, "This QR code isn't valid. Please ask the staff.");

export const serverError = () => jsonError(500, "Something went wrong. Please try again.");
