// Customer-facing order status, DERIVED from stored fields (SRS section 9.3).
// Pure: no clock access. Callers pass `now` (server-corrected on the client).

export type OrderStatus = "pending" | "accepted" | "served" | "rejected" | "cancelled";

export type DisplayState =
  | "pending"
  | "preparing"
  | "almost_ready"
  | "any_moment"
  | "delayed"
  | "served"
  | "rejected"
  | "cancelled";

export type StatusInput = {
  status: OrderStatus;
  accepted_at: string | null;
  ready_at: string | null;
};

export type OrderDisplay = {
  state: DisplayState;
  text: string;
  /** "Ready in ~N min" while preparing or almost ready, otherwise null. */
  countdown: string | null;
  /** Share of the wait time that has passed, 0..1, while accepted; otherwise null. */
  progress: number | null;
};

export const STATUS_TEXT: Record<DisplayState, string> = {
  pending: "Order received ✅ Waiting for confirmation",
  preparing: "Your food is being prepared 👨‍🍳",
  almost_ready: "Almost ready…",
  any_moment: "Just a moment — your food is on its way",
  delayed: "Sorry for the delay — we're on it",
  served: "Enjoy your meal 🍽️",
  rejected: "Sorry, we couldn't take this order. Please ask the staff.",
  cancelled: "This order was cancelled.",
};

const MINUTE = 60_000;

// Whole minutes rounded up; under one minute reads "less than a minute".
export function countdownText(remainingMs: number): string {
  if (remainingMs < MINUTE) return "Ready in less than a minute";
  return `Ready in ~${Math.ceil(remainingMs / MINUTE)} min`;
}

function display(state: DisplayState, countdown: string | null = null, progress: number | null = null): OrderDisplay {
  return { state, text: STATUS_TEXT[state], countdown, progress };
}

export function orderDisplay(order: StatusInput, graceMinutes: number, now: number): OrderDisplay {
  switch (order.status) {
    case "pending":
      return display("pending");
    case "served":
      return display("served");
    case "rejected":
      return display("rejected");
    case "cancelled":
      return display("cancelled");
    case "accepted":
      break;
  }

  const accepted = order.accepted_at ? Date.parse(order.accepted_at) : NaN;
  const ready = order.ready_at ? Date.parse(order.ready_at) : NaN;
  // Accepted without a wait time should not happen; show "being prepared".
  if (Number.isNaN(accepted) || Number.isNaN(ready)) return display("preparing");

  const total = ready - accepted;
  const elapsed = now - accepted;
  const p = total > 0 ? elapsed / total : now >= ready ? 1 : 0;
  const progress = Math.min(1, Math.max(0, p));

  if (p < 1) {
    const countdown = countdownText(ready - now);
    return display(p < 0.7 ? "preparing" : "almost_ready", countdown, progress);
  }

  const overdue = now - ready;
  return display(overdue < graceMinutes * MINUTE ? "any_moment" : "delayed", null, progress);
}
