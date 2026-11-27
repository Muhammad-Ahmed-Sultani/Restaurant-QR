// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  billChanges,
  buildBill,
  closePrompt,
  isWebLink,
  LINK_ERROR,
  linkError,
  linesTotal,
  mergeBillLines,
  parseBillNumber,
  parseBillSnapshot,
  receiptDateTime,
  visibleLinks,
  type BillOrder,
} from "./bill";
import { CODE128_PATTERNS, code128Bars, code128Values } from "./code128";
import type { OrderStatus } from "./order-status";

let seq = 0;
const order = (status: OrderStatus, items: [string, number, number][], id = `o${++seq}`): BillOrder => ({
  id,
  ref_no: seq,
  status,
  created_at: "2026-11-27T12:00:00Z",
  items: items.map(([name, price, quantity]) => ({ name, price, quantity })),
});

describe("bill lines", () => {
  test("identical items at the same price across orders become one line", () => {
    const lines = mergeBillLines([
      order("served", [["Karahi", 1850, 1], ["Naan", 60, 2]]),
      order("accepted", [["Naan", 60, 3], ["Lassi", 250, 1]]),
    ]);
    assert.deepEqual(lines, [
      { name: "Karahi", price: 1850, quantity: 1, amount: 1850 },
      { name: "Naan", price: 60, quantity: 5, amount: 300 },
      { name: "Lassi", price: 250, quantity: 1, amount: 250 },
    ]);
  });

  test("the same item at a different price stays a separate line", () => {
    const lines = mergeBillLines([order("served", [["Tea", 100, 1]]), order("served", [["Tea", 120, 2]])]);
    assert.equal(lines.length, 2);
    assert.deepEqual(lines.map((l) => [l.price, l.quantity, l.amount]), [[100, 1, 100], [120, 2, 240]]);
  });

  test("names are compared exactly (a different name is a different line)", () => {
    assert.equal(mergeBillLines([order("served", [["Tea", 100, 1], ["Green tea", 100, 1]])]).length, 2);
  });

  test("rejected and cancelled orders are left out", () => {
    const lines = mergeBillLines([
      order("served", [["Naan", 60, 1]]),
      order("rejected", [["Naan", 60, 4]]),
      order("cancelled", [["Karahi", 1850, 1]]),
    ]);
    assert.deepEqual(lines, [{ name: "Naan", price: 60, quantity: 1, amount: 60 }]);
  });

  test("totals are exact in cents", () => {
    const lines = mergeBillLines([order("served", [["Fries", 12.1, 3], ["Soda", 0.1, 1], ["Soda", 0.2, 1]])]);
    assert.equal(lines[0].amount, 36.3);
    assert.equal(linesTotal(lines), 36.6);
  });

  test("buildBill: total, item count, order ids and unserved orders", () => {
    const pending = order("pending", [["Naan", 60, 2]], "p");
    const accepted = order("accepted", [["Karahi", 1850, 1]], "a");
    const served = order("served", [["Naan", 60, 1]], "s");
    const rejected = order("rejected", [["Lassi", 250, 1]], "r");
    const bill = buildBill({ orders: [served, accepted, pending, rejected] });
    assert.equal(bill.total, 2030);
    assert.equal(bill.itemCount, 4);
    assert.deepEqual(bill.orderIds, ["s", "a", "p"]);
    assert.deepEqual(bill.unserved.map((o) => o.id), ["a", "p"]);
  });

  test("an empty bill totals zero", () => {
    const bill = buildBill({ orders: [] });
    assert.equal(bill.total, 0);
    assert.deepEqual(bill.lines, []);
  });

  test("parseBillSnapshot turns database numbers (strings) into numbers", () => {
    const snap = parseBillSnapshot({
      visit_id: "v",
      restaurant_id: "r",
      ref_no: 12,
      status: "closed",
      opened_at: "2026-11-27T10:00:00Z",
      closed_at: "2026-11-27T11:00:00Z",
      bill_token: null,
      bill_printed_at: null,
      table_label: "T1",
      orders: [{ id: "o", ref_no: 3, status: "served", created_at: "x", items: [{ name: "Tea", price: "12.50", quantity: 2 }] }],
    });
    assert.equal(snap.orders[0].items[0].price, 12.5);
    assert.equal(buildBill(snap).total, 25);
  });
});

describe("close after print", () => {
  const onBill = ["a", "b"];

  test("nothing changed: close, marking the unserved orders on the bill served", () => {
    const current = [
      { id: "a", status: "served" as const },
      { id: "b", status: "pending" as const },
      { id: "x", status: "cancelled" as const }, // cancelled before printing: not on the bill, not a change
    ];
    assert.deepEqual(billChanges(onBill, current), { added: [], removed: [] });
    assert.deepEqual(closePrompt({ orderIds: onBill }, current), { kind: "close", markServed: 1 });
  });

  test("all served: close marks nothing", () => {
    const current = [
      { id: "a", status: "served" as const },
      { id: "b", status: "served" as const },
    ];
    assert.deepEqual(closePrompt({ orderIds: onBill }, current), { kind: "close", markServed: 0 });
  });

  test("a new order after printing must not close", () => {
    const current = [
      { id: "a", status: "served" as const },
      { id: "b", status: "served" as const },
      { id: "c", status: "pending" as const },
    ];
    assert.deepEqual(billChanges(onBill, current).added.map((o) => o.id), ["c"]);
    assert.deepEqual(closePrompt({ orderIds: onBill }, current), { kind: "changed", added: 1, removed: 0 });
  });

  test("an order on the bill rejected or cancelled since must not close", () => {
    const current = [
      { id: "a", status: "served" as const },
      { id: "b", status: "rejected" as const },
    ];
    assert.deepEqual(billChanges(onBill, current).removed.map((o) => o.id), ["b"]);
    assert.deepEqual(closePrompt({ orderIds: onBill }, current), { kind: "changed", added: 0, removed: 1 });
  });

  test("a new order that was cancelled again is not a change", () => {
    const current = [
      { id: "a", status: "served" as const },
      { id: "b", status: "served" as const },
      { id: "c", status: "cancelled" as const },
    ];
    assert.equal(closePrompt({ orderIds: onBill }, current).kind, "close");
  });

  test("the table is no longer open: nothing to ask", () => {
    assert.deepEqual(closePrompt({ orderIds: onBill }, null), { kind: "closed" });
  });
});

describe("bill numbers", () => {
  test("accepts B-123, 123 and scanner input", () => {
    for (const input of ["B-123", "b-123", "B123", "B 123", "123", " 123 ", "B-123\n", "#123", "b#123"]) {
      assert.equal(parseBillNumber(input), 123, input);
    }
  });

  test("rejects anything else", () => {
    for (const input of ["", "B-", "O-123", "12a", "B-0", "0", "-5", "1.5", "B--1", "9999999999"]) {
      assert.equal(parseBillNumber(input), null, input);
    }
  });
});

describe("review and social links", () => {
  test("http and https links are accepted", () => {
    for (const url of ["https://instagram.com/demo", "http://example.com", "https://g.page/r/abc/review", "HTTPS://Example.com/x?y=1"]) {
      assert.equal(isWebLink(url), true, url);
      assert.equal(linkError(url), null, url);
    }
  });

  test("other schemes, missing scheme, spaces and junk are refused with a plain message", () => {
    for (const url of ["javascript:alert(1)", "ftp://example.com", "instagram.com/demo", "www.example.com", "https://", "https://exa mple.com", "mailto:a@b.co", "https://localhost", "https://user:pw@example.com", "data:text/html,hi"]) {
      assert.equal(isWebLink(url), false, url);
      assert.equal(linkError(url), LINK_ERROR, url);
    }
  });

  test("an empty link is allowed (no button)", () => {
    assert.equal(linkError(""), null);
    assert.equal(linkError("   "), null);
  });

  test("a button shows only when its switch is on and its link is filled and valid", () => {
    const links = {
      google_review: { url: "https://g.page/r/demo/review", enabled: true },
      instagram: { url: "https://instagram.com/demo", enabled: false },
      tiktok: { url: "", enabled: true },
      facebook: { url: "facebook.com/demo", enabled: true },
      website: { url: "https://demo.example", enabled: true },
    };
    assert.deepEqual(visibleLinks(links).map((l) => l.kind), ["google_review", "website"]);
  });

  test("defaults (all off and empty) or nothing stored show no buttons", () => {
    assert.deepEqual(visibleLinks(undefined), []);
    assert.deepEqual(visibleLinks({}), []);
  });
});

describe("receipt date and time", () => {
  test("uses the restaurant's time zone, not the machine's", () => {
    // 2026-11-27 19:05 UTC = 28 Nov 00:05 in Karachi (UTC+5), 27 Nov 14:05 in New York.
    assert.deepEqual(receiptDateTime("2026-11-27T19:05:00Z", "Asia/Karachi"), { date: "28 Nov 2026", time: "12:05 am" });
    assert.deepEqual(receiptDateTime("2026-11-27T19:05:00Z", "America/New_York"), { date: "27 Nov 2026", time: "2:05 pm" });
  });
});

describe("Code 128", () => {
  test("every symbol is 11 modules (stop 13), 3 bars and 3 spaces, all different", () => {
    assert.equal(CODE128_PATTERNS.length, 107);
    CODE128_PATTERNS.forEach((p, i) => {
      const sum = [...p].reduce((s, d) => s + Number(d), 0);
      assert.equal(sum, i === 106 ? 13 : 11, `symbol ${i}`);
    });
    assert.equal(new Set(CODE128_PATTERNS).size, 107);
  });

  test("start B, data, checksum and stop for B-123", () => {
    // B=34, -=13, 1=17, 2=18, 3=19; checksum = (104 + 34 + 26 + 51 + 72 + 95) % 103 = 73
    assert.deepEqual(code128Values("B-123"), [104, 34, 13, 17, 18, 19, 73, 106]);
  });

  test("bars: width in modules is 11 per symbol plus 13 for stop", () => {
    const { bars, modules } = code128Bars("B-123");
    assert.equal(modules, 11 * 7 + 13);
    assert.equal(bars[0].x, 0);
    assert.equal(bars.length, 7 * 3 + 4);
  });

  test("characters outside code set B are refused", () => {
    assert.throws(() => code128Values("B-1é"));
    assert.throws(() => code128Values(""));
  });
});
