// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { STATUS_TEXT, countdownText, orderDisplay, type StatusInput } from "./order-status";

const MIN = 60_000;
const T0 = Date.parse("2026-11-25T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

// Accepted at T0 with a 20 minute wait: p = 0.7 at T0 + 14 min, p = 1 at T0 + 20 min.
const accepted = (readyAfterMin = 20): StatusInput => ({
  status: "accepted",
  accepted_at: iso(T0),
  ready_at: iso(T0 + readyAfterMin * MIN),
});

describe("stored statuses", () => {
  const now = T0 + 3 * MIN;
  for (const status of ["pending", "served", "rejected", "cancelled"] as const) {
    test(status, () => {
      const result = orderDisplay({ status, accepted_at: null, ready_at: null }, 5, now);
      assert.equal(result.state, status);
      assert.equal(result.text, STATUS_TEXT[status]);
      assert.equal(result.countdown, null);
      assert.equal(result.progress, null);
    });
  }

  test("texts match SRS 9.3 exactly", () => {
    assert.equal(STATUS_TEXT.pending, "Order received ✅ Waiting for confirmation");
    assert.equal(STATUS_TEXT.preparing, "Your food is being prepared 👨‍🍳");
    assert.equal(STATUS_TEXT.almost_ready, "Almost ready…");
    assert.equal(STATUS_TEXT.any_moment, "Just a moment — your food is on its way");
    assert.equal(STATUS_TEXT.delayed, "Sorry for the delay — we're on it");
    assert.equal(STATUS_TEXT.served, "Enjoy your meal 🍽️");
    assert.equal(STATUS_TEXT.rejected, "Sorry, we couldn't take this order. Please ask the staff.");
    assert.equal(STATUS_TEXT.cancelled, "This order was cancelled.");
  });

  test("served wins even if ready_at is long past", () => {
    const result = orderDisplay({ ...accepted(), status: "served" }, 5, T0 + 90 * MIN);
    assert.equal(result.state, "served");
  });
});

describe("accepted orders", () => {
  test("just accepted: preparing with full countdown", () => {
    const result = orderDisplay(accepted(), 5, T0);
    assert.equal(result.state, "preparing");
    assert.equal(result.text, STATUS_TEXT.preparing);
    assert.equal(result.countdown, "Ready in ~20 min");
    assert.equal(result.progress, 0);
  });

  test("p just below 0.7 is preparing", () => {
    const result = orderDisplay(accepted(), 5, T0 + 14 * MIN - 1);
    assert.equal(result.state, "preparing");
    assert.equal(result.countdown, "Ready in ~7 min"); // 6 min + 1 ms, rounded up
  });

  test("p exactly 0.7 is almost ready", () => {
    const result = orderDisplay(accepted(), 5, T0 + 14 * MIN);
    assert.equal(result.state, "almost_ready");
    assert.equal(result.text, "Almost ready…");
    assert.equal(result.countdown, "Ready in ~6 min");
  });

  test("p just below 1 is almost ready with less than a minute", () => {
    const result = orderDisplay(accepted(), 5, T0 + 20 * MIN - 1);
    assert.equal(result.state, "almost_ready");
    assert.equal(result.countdown, "Ready in less than a minute");
  });

  test("p exactly 1 is any moment, no countdown", () => {
    const result = orderDisplay(accepted(), 5, T0 + 20 * MIN);
    assert.equal(result.state, "any_moment");
    assert.equal(result.text, STATUS_TEXT.any_moment);
    assert.equal(result.countdown, null);
    assert.equal(result.progress, 1);
  });

  test("overdue just under the grace period is still any moment", () => {
    const result = orderDisplay(accepted(), 5, T0 + 25 * MIN - 1);
    assert.equal(result.state, "any_moment");
  });

  test("overdue exactly the grace period is delayed", () => {
    const result = orderDisplay(accepted(), 5, T0 + 25 * MIN);
    assert.equal(result.state, "delayed");
    assert.equal(result.text, STATUS_TEXT.delayed);
    assert.equal(result.countdown, null);
  });

  test("grace 0 means delayed as soon as ready_at passes", () => {
    assert.equal(orderDisplay(accepted(), 0, T0 + 20 * MIN).state, "delayed");
  });

  test("a different grace setting moves the boundary", () => {
    assert.equal(orderDisplay(accepted(), 10, T0 + 29 * MIN).state, "any_moment");
    assert.equal(orderDisplay(accepted(), 10, T0 + 30 * MIN).state, "delayed");
  });

  test("progress is clamped to 0..1", () => {
    assert.equal(orderDisplay(accepted(), 5, T0 - MIN).progress, 0);
    assert.equal(orderDisplay(accepted(), 5, T0 + 60 * MIN).progress, 1);
  });

  test("zero-minute wait time does not divide by zero", () => {
    assert.equal(orderDisplay(accepted(0), 5, T0 - 1).state, "preparing");
    assert.equal(orderDisplay(accepted(0), 5, T0).state, "any_moment");
  });

  test("accepted without timestamps falls back to preparing", () => {
    const result = orderDisplay({ status: "accepted", accepted_at: null, ready_at: null }, 5, T0);
    assert.equal(result.state, "preparing");
    assert.equal(result.countdown, null);
  });
});

describe("ready_at extended by 5 minutes (+5 min at the counter)", () => {
  test("almost ready moves back to preparing", () => {
    const now = T0 + 16 * MIN;
    assert.equal(orderDisplay(accepted(20), 5, now).state, "almost_ready"); // p = 0.8
    const extended = orderDisplay(accepted(25), 5, now); // p = 0.64
    assert.equal(extended.state, "preparing");
    assert.equal(extended.countdown, "Ready in ~9 min");
  });

  test("any moment returns to almost ready with a new countdown", () => {
    const now = T0 + 22 * MIN;
    assert.equal(orderDisplay(accepted(20), 5, now).state, "any_moment");
    const extended = orderDisplay(accepted(25), 5, now); // p = 0.88
    assert.equal(extended.state, "almost_ready");
    assert.equal(extended.countdown, "Ready in ~3 min");
  });

  test("delayed returns to any moment", () => {
    const now = T0 + 26 * MIN;
    assert.equal(orderDisplay(accepted(20), 5, now).state, "delayed");
    assert.equal(orderDisplay(accepted(25), 5, now).state, "any_moment");
  });
});

describe("countdownText", () => {
  test("under one minute", () => {
    assert.equal(countdownText(0), "Ready in less than a minute");
    assert.equal(countdownText(59_999), "Ready in less than a minute");
  });
  test("rounds up to whole minutes", () => {
    assert.equal(countdownText(60_000), "Ready in ~1 min");
    assert.equal(countdownText(60_001), "Ready in ~2 min");
    assert.equal(countdownText(15 * MIN), "Ready in ~15 min");
    assert.equal(countdownText(14 * MIN + 1), "Ready in ~15 min");
  });
});
