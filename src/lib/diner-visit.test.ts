// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  KEEP_MS,
  addressFor,
  applyEnd,
  applyFeed,
  billToOpen,
  closeBill,
  dinerScreen,
  emptyMemory,
  parseMemory,
  rememberOrder,
  startPage,
  urlState,
  type BillRef,
  type FeedView,
  type VisitMemory,
} from "./diner-visit";

const T0 = Date.parse("2026-11-28T12:00:00.000Z");
const BILL: BillRef = { token: "t".repeat(32), ref_no: 41, printed_at: "2026-11-28T12:30:00.000Z" };
const REPRINT: BillRef = { ...BILL, printed_at: "2026-11-28T12:40:00.000Z" };
const feed = (visitId: string | null, orderIds: string[] = [], bill: BillRef | null = null): FeedView => ({
  visitId,
  bill,
  orderIds,
});
const OPEN = { closed: true, bill: null, served: false };

// A phone that took part in visit "v1" and placed order "o1".
function partOfV1(): VisitMemory {
  const joined = applyFeed(emptyMemory(T0), feed("v1"), T0).memory;
  return rememberOrder(joined, "o1", T0);
}

// The phone's visit left the feed; returns the memory after the server answered.
function closeV1(memory: VisitMemory, end: Parameters<typeof applyEnd>[2], next = feed(null)) {
  const step = applyFeed(memory, next, T0 + 1);
  assert.equal(step.check, "v1", "the phone asks about its visit");
  return applyEnd(step.memory, "v1", end, T0 + 2);
}

describe("while the table is open", () => {
  test("a fresh phone orders normally and joins the open visit", () => {
    const memory = applyFeed(emptyMemory(T0), feed("v1"), T0).memory;
    assert.equal(memory.visitId, "v1");
    assert.equal(dinerScreen(memory), "order");
  });

  test("a printed bill opens by itself once, and again after a reprint", () => {
    let memory = applyFeed(partOfV1(), feed("v1", ["o1"], BILL), T0).memory;
    assert.deepEqual(billToOpen(memory), BILL);
    assert.equal(dinerScreen(memory), "order", "the page stays usable under the bill");
    memory = closeBill(memory, T0);
    assert.equal(billToOpen(memory), null);
    memory = applyFeed(memory, feed("v1", ["o1"], REPRINT), T0).memory;
    assert.deepEqual(billToOpen(memory), REPRINT);
  });
});

describe("the table closes (SRS 8.1)", () => {
  test("with a printed bill: the bill stays on screen, then the thank-you", () => {
    const printed = applyFeed(partOfV1(), feed("v1", ["o1"], BILL), T0).memory;
    const { memory, clearCart } = closeV1(printed, { closed: true, bill: BILL, served: true });
    assert.equal(dinerScreen(memory), "bill");
    assert.equal(clearCart, true, "the next scan starts with an empty cart");
    assert.equal(dinerScreen(closeBill(memory, T0 + 3)), "thanks");
  });

  test("bill printed while the phone was asleep: it opens after waking", () => {
    // The phone never saw the print; the server tells it.
    const { memory } = closeV1(partOfV1(), { closed: true, bill: BILL, served: true });
    assert.equal(dinerScreen(memory), "bill");
    assert.deepEqual(memory.ended?.bill, BILL);
  });

  test("no bill but a served order: straight to the thank-you", () => {
    const { memory, clearCart } = closeV1(partOfV1(), { closed: true, bill: null, served: true });
    assert.equal(dinerScreen(memory), "thanks");
    assert.equal(clearCart, true);
  });

  test("nothing served and no bill: the page stays usable", () => {
    const { memory, clearCart } = closeV1(partOfV1(), OPEN);
    assert.equal(dinerScreen(memory), "order");
    assert.equal(memory.visitId, null);
    assert.equal(clearCart, false, "the cart is kept");
    // A waiter call from this page starts a new visit, which the phone joins.
    const next = applyFeed(memory, feed("v2"), T0 + 5);
    assert.equal(next.check, null);
    assert.equal(next.memory.visitId, "v2");
    assert.equal(dinerScreen(next.memory), "order");
  });

  test("an unknown visit (not of this table) is simply forgotten", () => {
    const { memory } = closeV1(partOfV1(), null);
    assert.equal(dinerScreen(memory), "order");
    assert.equal(memory.visitId, null);
  });

  test("the server still sees the visit open: nothing changes yet", () => {
    const step = applyFeed(partOfV1(), feed(null), T0);
    const after = applyEnd(step.memory, "v1", { closed: false, bill: null, served: false }, T0);
    assert.equal(after.memory, step.memory);
  });

  test("an answer about another visit is ignored", () => {
    const memory = partOfV1();
    assert.equal(applyEnd(memory, "v9", { closed: true, bill: BILL, served: true }, T0).memory, memory);
  });

  test("a new group's visit at the table does not end the thank-you", () => {
    const { memory } = closeV1(partOfV1(), { closed: true, bill: null, served: true });
    const later = applyFeed(memory, feed("v2", ["someone-else"]), T0 + 9);
    assert.equal(dinerScreen(later.memory), "thanks");
    assert.equal(later.check, null);
  });

  test("this phone's own order already in a newer visit: show that visit", () => {
    // The order went in while the table was being closed.
    const memory = rememberOrder(partOfV1(), "o2", T0);
    const step = applyFeed(memory, feed("v2", ["o2"]), T0 + 1);
    assert.equal(step.check, null);
    assert.equal(step.memory.visitId, "v2");
    assert.equal(dinerScreen(step.memory), "order");
  });

  test("own order shows up in a newer visit after the thank-you: back to ordering", () => {
    const { memory } = closeV1(partOfV1(), { closed: true, bill: null, served: true });
    const withOrder = rememberOrder(memory, "o3", T0 + 3);
    const step = applyFeed(withOrder, feed("v2", ["o3"]), T0 + 4);
    assert.equal(dinerScreen(step.memory), "order");
    assert.equal(step.memory.visitId, "v2");
  });

  test("the feed showing a newer visit (not ours) also ends the phone's visit", () => {
    const { memory } = closeV1(partOfV1(), { closed: true, bill: null, served: true }, feed("v2", ["x"]));
    assert.equal(dinerScreen(memory), "thanks");
  });
});

describe("refresh, Back, sleep and new scans", () => {
  const thanks = () => closeV1(partOfV1(), { closed: true, bill: null, served: true }).memory;

  test("refresh of the thank-you keeps it", () => {
    const { memory, clearCart } = startPage(thanks(), "done", T0 + 10);
    assert.equal(dinerScreen(memory), "thanks");
    assert.equal(clearCart, false);
  });

  test("refresh of the thank-you without storage keeps it (the address says so)", () => {
    const { memory } = startPage(null, "done", T0);
    assert.equal(dinerScreen(memory), "thanks");
    // ... until this phone's own order shows up in a visit (another tab of the phone).
    const own = rememberOrder(memory, "o5", T0);
    assert.equal(dinerScreen(applyFeed(own, feed("v3", ["o5"]), T0).memory), "order");
  });

  test("an open bill survives a refresh", () => {
    const printed = closeV1(partOfV1(), { closed: true, bill: BILL, served: true }).memory;
    assert.equal(dinerScreen(startPage(printed, "done", T0 + 10).memory), "bill");
  });

  test("a new scan after the thank-you starts normal ordering with an empty cart", () => {
    const { memory, clearCart, scan } = startPage(thanks(), "new", T0 + 10);
    assert.equal(dinerScreen(memory), "order");
    assert.equal(memory.visitId, null);
    assert.equal(clearCart, true);
    assert.equal(scan, false);
  });

  test("a new scan while the phone's visit is still open just carries on", () => {
    const start = startPage(partOfV1(), "new", T0 + 10);
    assert.equal(start.scan, true);
    const step = applyFeed(start.memory, feed("v1", ["o1"]), T0 + 11, start.scan);
    assert.equal(step.memory.visitId, "v1");
    assert.equal(step.clearCart, false);
    assert.equal(step.check, null);
  });

  test("a new scan after the visit ended unseen starts fresh, no thank-you, no old bill", () => {
    const start = startPage(partOfV1(), "new", T0 + 10);
    const step = applyFeed(start.memory, feed(null), T0 + 11, start.scan);
    assert.equal(step.check, null, "never asks about the old visit");
    assert.equal(step.clearCart, true);
    assert.equal(dinerScreen(step.memory), "order");
    assert.equal(step.memory.visitId, null);
  });

  test("a tab restored after sleep (address ?visit=on) still finds its visit's end", () => {
    const start = startPage(partOfV1(), "on", T0 + 10);
    assert.equal(start.scan, false);
    const step = applyFeed(start.memory, feed(null), T0 + 11, start.scan);
    assert.equal(step.check, "v1");
    const end = applyEnd(step.memory, "v1", { closed: true, bill: BILL, served: true }, T0 + 12);
    assert.equal(dinerScreen(end.memory), "bill");
  });

  test("a phone that was never part of the visit never sees its end", () => {
    const start = startPage(null, "new", T0);
    const step = applyFeed(start.memory, feed(null), T0);
    assert.equal(step.check, null);
    assert.equal(dinerScreen(step.memory), "order");
    assert.equal(billToOpen(step.memory), null);
  });

  test("memories older than 12 hours are forgotten", () => {
    const { memory } = startPage(thanks(), "on", T0 + KEEP_MS + 10);
    assert.equal(dinerScreen(memory), "order");
  });

  test("addresses", () => {
    assert.equal(urlState(""), "new");
    assert.equal(urlState("?visit=on"), "on");
    assert.equal(urlState("?visit=done"), "done");
    assert.equal(urlState("?visit=other"), "new");
    assert.equal(addressFor("order"), "on");
    assert.equal(addressFor("bill"), "done");
    assert.equal(addressFor("thanks"), "done");
  });
});

describe("storage", () => {
  test("round trip", () => {
    const memory = closeV1(partOfV1(), { closed: true, bill: BILL, served: true }).memory;
    assert.deepEqual(parseMemory(JSON.parse(JSON.stringify(memory))), memory);
  });

  test("malformed values count as nothing", () => {
    assert.equal(parseMemory(null), null);
    assert.equal(parseMemory("x"), null);
    assert.equal(parseMemory({ visitId: "v1" }), null);
    const odd = parseMemory({ visitId: 3, bill: { token: 1 }, own: ["a", 2], ended: { visitId: 5 }, at: T0 });
    assert.deepEqual(odd, { visitId: null, bill: null, shown: null, own: ["a"], ended: null, at: T0 });
  });
});
