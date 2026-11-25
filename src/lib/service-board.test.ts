// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  chatThreads,
  detectNew,
  enabledRequestTypes,
  MESSAGE_MAX,
  messageBodySchema,
  requestTypeSchema,
  sortRequests,
  unreadForCustomer,
  type Sender,
} from "./service-board";

const T0 = Date.parse("2026-11-25T12:00:00.000Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

function message(id: string, visit_id: string, sender: Sender, minutes: number, read: string | null = null) {
  return { id, visit_id, sender, created_at: at(minutes), read_by_staff_at: read, body: id };
}

describe("messageBodySchema", () => {
  test("trims and accepts 1 to 500 characters", () => {
    assert.equal(messageBodySchema.parse("  Hello \n"), "Hello");
    assert.equal(messageBodySchema.parse("x".repeat(MESSAGE_MAX)).length, MESSAGE_MAX);
  });
  test("rejects empty, blank and too long", () => {
    assert.equal(messageBodySchema.safeParse("").success, false);
    assert.equal(messageBodySchema.safeParse(" \n\t ").success, false);
    assert.equal(messageBodySchema.safeParse("x".repeat(MESSAGE_MAX + 1)).success, false);
    assert.equal(messageBodySchema.safeParse(42).success, false);
  });
  test("counts after trimming", () => {
    assert.equal(messageBodySchema.safeParse(`  ${"x".repeat(MESSAGE_MAX)}  `).success, true);
  });
});

describe("request types", () => {
  test("only waiter and bill", () => {
    assert.equal(requestTypeSchema.safeParse("waiter").success, true);
    assert.equal(requestTypeSchema.safeParse("bill").success, true);
    assert.equal(requestTypeSchema.safeParse("dessert").success, false);
  });
  test("enabledRequestTypes follows the switches", () => {
    assert.deepEqual(enabledRequestTypes({ call_waiter_enabled: true, request_bill_enabled: true }), ["waiter", "bill"]);
    assert.deepEqual(enabledRequestTypes({ call_waiter_enabled: false, request_bill_enabled: true }), ["bill"]);
    assert.deepEqual(enabledRequestTypes({ call_waiter_enabled: true, request_bill_enabled: false }), ["waiter"]);
    assert.deepEqual(enabledRequestTypes({ call_waiter_enabled: false, request_bill_enabled: false }), []);
  });
});

describe("unreadForCustomer", () => {
  test("counts only staff replies nobody at the table has opened", () => {
    const list = [
      { sender: "customer" as const, read_by_customer_at: null },
      { sender: "staff" as const, read_by_customer_at: null },
      { sender: "staff" as const, read_by_customer_at: at(1) },
      { sender: "staff" as const, read_by_customer_at: null },
    ];
    assert.equal(unreadForCustomer(list), 2);
    assert.equal(unreadForCustomer([]), 0);
  });
});

describe("chatThreads", () => {
  const visits = [
    { id: "v1", table_id: "t1", table_label: "T1" },
    { id: "v2", table_id: "t2", table_label: "T2" },
    { id: "v3", table_id: "t3", table_label: "T3" },
  ];

  test("one thread per open visit with messages, newest activity first", () => {
    const threads = chatThreads(visits, [
      message("a", "v1", "customer", 1),
      message("b", "v2", "customer", 2),
      message("c", "v1", "staff", 5),
      message("x", "closed-visit", "customer", 9),
    ]);
    assert.deepEqual(
      threads.map((t) => t.table_label),
      ["T1", "T2"],
    );
    assert.equal(threads[0].last_at, at(5));
    assert.deepEqual(
      threads[0].messages.map((m) => m.id),
      ["a", "c"],
    );
  });

  test("messages inside a thread are oldest first even if given out of order", () => {
    const [thread] = chatThreads(visits, [message("late", "v1", "customer", 3), message("early", "v1", "customer", 1)]);
    assert.deepEqual(
      thread.messages.map((m) => m.id),
      ["early", "late"],
    );
  });

  test("unread counts customer messages without read_by_staff_at", () => {
    const [thread] = chatThreads(visits, [
      message("a", "v3", "customer", 1, at(2)),
      message("b", "v3", "customer", 3),
      message("c", "v3", "staff", 4),
      message("d", "v3", "customer", 5),
    ]);
    assert.equal(thread.unread, 2);
  });

  test("no messages, no threads", () => {
    assert.deepEqual(chatThreads(visits, []), []);
  });
});

describe("sortRequests", () => {
  test("oldest first, stable by id", () => {
    const sorted = sortRequests([
      { id: "b", created_at: at(3) },
      { id: "c", created_at: at(1) },
      { id: "a", created_at: at(3) },
    ]);
    assert.deepEqual(
      sorted.map((r) => r.id),
      ["c", "a", "b"],
    );
  });
});

describe("detectNew (request and message sounds)", () => {
  test("items already known at shift start are not fresh", () => {
    const baseline = new Set(["r1", "m1"]);
    const { fresh } = detectNew(baseline, [{ id: "r1" }, { id: "m1" }]);
    assert.deepEqual(fresh, []);
  });

  test("a new item is fresh once; refetches and reconnects do not repeat it", () => {
    const first = detectNew(new Set(["r1"]), [{ id: "r1" }, { id: "r2" }]);
    assert.deepEqual(first.fresh, ["r2"]);
    const refetch = detectNew(first.seen, [{ id: "r1" }, { id: "r2" }]);
    assert.deepEqual(refetch.fresh, []);
    // Gone (seen at the counter) and back in a later list: still not fresh.
    const later = detectNew(detectNew(refetch.seen, []).seen, [{ id: "r2" }]);
    assert.deepEqual(later.fresh, []);
  });

  test("only candidates sound, but every id is remembered", () => {
    const items = [
      { id: "m1", sender: "staff" as Sender },
      { id: "m2", sender: "customer" as Sender },
    ];
    const result = detectNew(new Set<string>(), items, (m) => m.sender === "customer");
    assert.deepEqual(result.fresh, ["m2"]);
    assert.equal(result.seen.has("m1"), true);
  });

  test("several new at once: one each", () => {
    const { fresh } = detectNew(new Set<string>(), [{ id: "a" }, { id: "b" }, { id: "c" }]);
    assert.equal(fresh.length, 3);
  });

  test("does not change the set it was given", () => {
    const seen = new Set(["a"]);
    detectNew(seen, [{ id: "b" }]);
    assert.deepEqual([...seen], ["a"]);
  });
});
