// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  billTotal,
  addedReadyAt,
  detectCustomerCancels,
  detectNewPending,
  formatClock,
  formatSince,
  inProgress,
  isOverdue,
  newOrders,
  parseMinutes,
  readyAtFor,
  remainingMs,
  visitSummaries,
} from "./counter-board";
import type { CounterOrder, CounterVisit } from "./counter/types";

const SEC = 1_000;
const MIN = 60 * SEC;
const T0 = Date.parse("2026-11-25T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function order(id: string, patch: Partial<CounterOrder> = {}): CounterOrder {
  return {
    id,
    visit_id: "v1",
    table_id: "t1",
    table_label: "T1",
    status: "pending",
    note: null,
    total: 10,
    created_at: iso(T0),
    accepted_at: null,
    ready_at: null,
    served_at: null,
    cancelled_by: null,
    items: [],
    ...patch,
  };
}
const accepted = (id: string, readyInMin: number, patch: Partial<CounterOrder> = {}) =>
  order(id, { status: "accepted", accepted_at: iso(T0), ready_at: iso(T0 + readyInMin * MIN), ...patch });

describe("overdue and countdown", () => {
  const o = accepted("a", 15);

  test("not overdue before or exactly at ready_at", () => {
    assert.equal(isOverdue(o, T0 + 10 * MIN), false);
    assert.equal(isOverdue(o, T0 + 15 * MIN), false);
  });
  test("overdue one millisecond after ready_at", () => {
    assert.equal(isOverdue(o, T0 + 15 * MIN + 1), true);
  });
  test("only accepted orders can be overdue", () => {
    assert.equal(isOverdue({ ...o, status: "served" }, T0 + 60 * MIN), false);
    assert.equal(isOverdue({ ...o, status: "pending", ready_at: null }, T0 + 60 * MIN), false);
  });
  test("remaining time is negative once late", () => {
    assert.equal(remainingMs(o, T0 + 10 * MIN), 5 * MIN);
    assert.equal(remainingMs(o, T0 + 17 * MIN), -2 * MIN);
  });
  test("clock format", () => {
    assert.equal(formatClock(5 * MIN), "5:00");
    assert.equal(formatClock(4 * MIN + 59 * SEC + 1), "5:00"); // rounds up while counting down
    assert.equal(formatClock(500), "0:01");
    assert.equal(formatClock(0), "0:00");
    assert.equal(formatClock(-2 * MIN - 5 * SEC - 900), "2:05"); // late: whole seconds passed
    assert.equal(formatClock(75 * MIN), "1:15:00");
  });
  test("time since placed", () => {
    assert.equal(formatSince(iso(T0), T0 + 30 * SEC), "just now");
    assert.equal(formatSince(iso(T0), T0 + 4 * MIN + 10 * SEC), "4 min");
    assert.equal(formatSince(iso(T0), T0 + 65 * MIN), "1 h 05 min");
    assert.equal(formatSince(iso(T0), T0 - 5 * SEC), "just now"); // small clock skew
  });
});

describe("sorting", () => {
  test("new orders: only pending, oldest first", () => {
    const list = [
      order("late", { created_at: iso(T0 + 2 * MIN) }),
      accepted("x", 10),
      order("early", { created_at: iso(T0) }),
    ];
    assert.deepEqual(newOrders(list).map((o) => o.id), ["early", "late"]);
  });

  test("in progress: overdue on top (latest first), then soonest ready", () => {
    const now = T0 + 20 * MIN;
    const list = [
      accepted("ready-in-10", 30),
      accepted("late-2", 18),
      accepted("ready-in-5", 25),
      accepted("late-8", 12),
      order("pending"),
      order("served", { status: "served" }),
    ];
    assert.deepEqual(inProgress(list, now).map((o) => o.id), ["late-8", "late-2", "ready-in-5", "ready-in-10"]);
  });

  test("an order moves to the top the moment it becomes overdue", () => {
    const list = [accepted("soon", 10), accepted("later", 12)];
    // At T0+11 "soon" is overdue and "later" is not; at T0+9 neither is.
    assert.deepEqual(inProgress(list, T0 + 9 * MIN).map((o) => o.id), ["soon", "later"]);
    const reversed = [accepted("soon", 12), accepted("later", 10, { id: "late-one" })];
    assert.deepEqual(inProgress(reversed, T0 + 11 * MIN).map((o) => o.id), ["late-one", "soon"]);
  });
});

describe("totals and tables", () => {
  test("bill excludes cancelled and rejected, no float drift", () => {
    const list = [
      order("a", { total: 0.1 }),
      order("b", { total: 0.2, status: "served" }),
      order("c", { total: 99, status: "cancelled" }),
      order("d", { total: 50, status: "rejected" }),
    ];
    assert.equal(billTotal(list), 0.3);
  });

  test("visit summaries: counts, served, unserved, label order", () => {
    const visits: CounterVisit[] = [
      { id: "v10", table_id: "t10", table_label: "T10", opened_at: iso(T0) },
      { id: "v2", table_id: "t2", table_label: "T2", opened_at: iso(T0) },
    ];
    const list = [
      order("p", { visit_id: "v2", total: 5 }),
      order("s", { visit_id: "v2", total: 7.5, status: "served" }),
      order("x", { visit_id: "v2", total: 100, status: "cancelled" }),
      accepted("a", 10, { visit_id: "v10", total: 3 }),
    ];
    const [t2, t10] = visitSummaries(visits, list);
    assert.equal(t2.table_label, "T2");
    assert.equal(t10.table_label, "T10");
    assert.equal(t2.orders.length, 2);
    assert.equal(t2.total, 12.5);
    assert.deepEqual(t2.served.map((o) => o.id), ["s"]);
    assert.deepEqual(t2.unserved.map((o) => o.id), ["p"]);
    assert.deepEqual(t10.unserved.map((o) => o.id), ["a"]);
  });

  test("empty visit (only a cancelled order) has total 0", () => {
    const visits: CounterVisit[] = [{ id: "v1", table_id: "t1", table_label: "T1", opened_at: iso(T0) }];
    const [only] = visitSummaries(visits, [order("c", { status: "cancelled" })]);
    assert.equal(only.orders.length, 0);
    assert.equal(only.total, 0);
  });
});

describe("new-order detection (sound)", () => {
  test("baseline: everything already there is seen, nothing is fresh twice", () => {
    const first = detectNewPending(new Set(), [order("a"), order("b")]);
    assert.deepEqual(first.fresh, ["a", "b"]); // caller ignores fresh for the baseline
    const again = detectNewPending(first.seen, [order("a"), order("b")]);
    assert.deepEqual(again.fresh, []);
  });

  test("one new pending order is fresh exactly once (refetch, reconnect)", () => {
    let seen = detectNewPending(new Set(), [order("a")]).seen;
    const next = detectNewPending(seen, [order("a"), order("new")]);
    assert.deepEqual(next.fresh, ["new"]);
    seen = next.seen;
    assert.deepEqual(detectNewPending(seen, [order("a"), order("new")]).fresh, []);
    assert.deepEqual(detectNewPending(seen, [order("new", { status: "accepted" })]).fresh, []);
  });

  test("an order first seen already accepted (another screen) is not fresh", () => {
    const result = detectNewPending(new Set(["a"]), [accepted("b", 10)]);
    assert.deepEqual(result.fresh, []);
    assert.ok(result.seen.has("b"));
  });

  test("an order that leaves and comes back is not fresh again", () => {
    const seen = detectNewPending(new Set(), [order("a")]).seen;
    const gone = detectNewPending(seen, []);
    assert.deepEqual(detectNewPending(gone.seen, [order("a")]).fresh, []);
  });
});

describe("customer cancel notice", () => {
  test("pending -> cancelled by customer is reported", () => {
    const prev = [order("a"), order("b"), accepted("c", 10)];
    const next = [
      order("a", { status: "cancelled", cancelled_by: "customer" }),
      order("b", { status: "cancelled", cancelled_by: "staff" }),
      accepted("c", 10, { status: "cancelled", cancelled_by: "customer" }),
    ];
    assert.deepEqual(detectCustomerCancels(prev, next).map((o) => o.id), ["a"]);
  });

  test("already cancelled last time is not reported again", () => {
    const cancelled = order("a", { status: "cancelled", cancelled_by: "customer" });
    assert.deepEqual(detectCustomerCancels([cancelled], [cancelled]), []);
  });
});

describe("accept and add time", () => {
  test("ready_at = accepted_at + minutes", () => {
    assert.equal(readyAtFor(new Date(T0), 20).toISOString(), iso(T0 + 20 * MIN));
  });
  test("on time: the minutes go on top of the current ready time (milliseconds kept)", () => {
    const now = new Date(Date.parse("2026-11-25T12:10:00.000Z"));
    assert.equal(addedReadyAt("2026-11-25T12:20:00.123+00:00", 5, now).toISOString(), "2026-11-25T12:25:00.123Z");
    assert.equal(addedReadyAt("2026-11-25T12:20:00.000Z", 2, now).toISOString(), "2026-11-25T12:22:00.000Z");
    assert.equal(addedReadyAt("2026-11-25T12:20:00.000Z", 10, now).toISOString(), "2026-11-25T12:30:00.000Z");
  });
  test("late: the minutes count from now, not from the old ready time", () => {
    const now = new Date(T0 + 30 * MIN);
    assert.equal(addedReadyAt(iso(T0 + 20 * MIN), 5, now).toISOString(), iso(T0 + 35 * MIN));
    assert.equal(addedReadyAt(iso(T0 + 20 * MIN), 240, now).toISOString(), iso(T0 + 270 * MIN));
  });
  test("exactly at the ready time counts from that moment", () => {
    assert.equal(addedReadyAt(iso(T0), 2, new Date(T0)).toISOString(), iso(T0 + 2 * MIN));
  });
  test("the result is always in the future", () => {
    for (const offset of [-120, -1, 0, 1, 60]) {
      const now = new Date(T0);
      assert.ok(addedReadyAt(iso(T0 + offset * MIN), 1, now).getTime() > now.getTime());
    }
  });
  test("minutes: whole numbers from 1 to 240 only", () => {
    assert.equal(parseMinutes("1"), 1);
    assert.equal(parseMinutes(" 45 "), 45);
    assert.equal(parseMinutes(240), 240);
    for (const bad of ["0", "241", "999", "1.5", "-3", "", "abc", "1e2", "0x10", 0, 241, 2.5]) {
      assert.equal(parseMinutes(bad), null, String(bad));
    }
  });
});
