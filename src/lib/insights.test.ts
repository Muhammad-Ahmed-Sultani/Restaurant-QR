// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { csvCell, toCsv } from "./csv";
import {
  addDays,
  averageBill,
  billTotals,
  businessDate,
  canonicalTimeZone,
  defaultGroup,
  describePrevious,
  formatCompact,
  formatHour,
  formatRange,
  formatShortRange,
  formatTime,
  insightsSearch,
  isIsoDate,
  isValidTimeZone,
  isoWeekday,
  lineTotal,
  niceTicks,
  orderTotal,
  parseInsightsQuery,
  parseRefSearch,
  percentChange,
  presetRange,
  previousRange,
  rangeLength,
} from "./insights";

const KHI = "Asia/Karachi"; // UTC+5, no daylight saving

describe("businessDate", () => {
  // 2026-11-27 local Karachi time = UTC - 5 hours.
  const at = (localIso: string, offset = "+05:00") => new Date(`${localIso}${offset}`);

  test("00:30 belongs to the previous day with a 5 am start", () => {
    assert.equal(businessDate(at("2026-11-28T00:30:00"), KHI, 5), "2026-11-27");
  });
  test("04:59:59 still belongs to the previous day", () => {
    assert.equal(businessDate(at("2026-11-28T04:59:59"), KHI, 5), "2026-11-27");
  });
  test("exactly 05:00 starts the new day", () => {
    assert.equal(businessDate(at("2026-11-28T05:00:00"), KHI, 5), "2026-11-28");
  });
  test("late evening stays on its own date", () => {
    assert.equal(businessDate(at("2026-11-27T23:59:00"), KHI, 5), "2026-11-27");
  });
  test("start hour 0 means plain calendar dates", () => {
    assert.equal(businessDate(at("2026-11-28T00:30:00"), KHI, 0), "2026-11-28");
  });
  test("uses the restaurant's zone, not the machine's", () => {
    // 2026-11-27 20:30 UTC is 01:30 on the 28th in Karachi (previous business day),
    // but 15:30 on the 27th in New York.
    const instant = new Date("2026-11-27T20:30:00Z");
    assert.equal(businessDate(instant, KHI, 5), "2026-11-27");
    assert.equal(businessDate(instant, "America/New_York", 5), "2026-11-27");
    // 2026-11-28 08:30 UTC: 13:30 on the 28th in Karachi, 03:30 on the 28th in New York.
    assert.equal(businessDate(new Date("2026-11-28T08:30:00Z"), KHI, 5), "2026-11-28");
    assert.equal(businessDate(new Date("2026-11-28T08:30:00Z"), "America/New_York", 5), "2026-11-27");
  });
  test("daylight saving zones keep the wall-clock rule", () => {
    // London, 29 March 2026: clocks go 01:00 -> 02:00. 04:30 local is still before 5 am.
    assert.equal(businessDate(new Date("2026-03-29T03:30:00Z"), "Europe/London", 5), "2026-03-28");
    assert.equal(businessDate(new Date("2026-03-29T04:00:00Z"), "Europe/London", 5), "2026-03-29");
  });
});

describe("time zones", () => {
  test("validates IANA names", () => {
    assert.equal(isValidTimeZone("Asia/Karachi"), true);
    assert.equal(isValidTimeZone("Not/AZone"), false);
    assert.equal(isValidTimeZone(""), false);
  });
  test("canonical spelling", () => {
    assert.equal(canonicalTimeZone("asia/karachi"), "Asia/Karachi");
  });
});

describe("calendar maths", () => {
  test("isIsoDate rejects impossible dates", () => {
    assert.equal(isIsoDate("2026-02-28"), true);
    assert.equal(isIsoDate("2026-02-30"), false);
    assert.equal(isIsoDate("2026-2-3"), false);
    assert.equal(isIsoDate(20261127), false);
  });
  test("addDays crosses months and years", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  });
  test("isoWeekday: Monday 1 ... Sunday 7", () => {
    assert.equal(isoWeekday("2026-11-23"), 1);
    assert.equal(isoWeekday("2026-11-29"), 7);
  });
});

describe("presets and comparison periods", () => {
  const friday = "2026-11-27";
  test("today and yesterday", () => {
    assert.deepEqual(presetRange("today", friday), { from: friday, to: friday });
    assert.deepEqual(presetRange("yesterday", friday), { from: "2026-11-26", to: "2026-11-26" });
  });
  test("this week starts on Monday", () => {
    assert.deepEqual(presetRange("week", friday), { from: "2026-11-23", to: friday });
    assert.deepEqual(presetRange("week", "2026-11-23"), { from: "2026-11-23", to: "2026-11-23" });
    assert.deepEqual(presetRange("week", "2026-11-29"), { from: "2026-11-23", to: "2026-11-29" });
  });
  test("this month starts on the 1st", () => {
    assert.deepEqual(presetRange("month", friday), { from: "2026-11-01", to: friday });
  });
  test("previous period always has the same length", () => {
    const today = previousRange({ from: friday, to: friday }, "today");
    assert.deepEqual(today, { from: "2026-11-26", to: "2026-11-26" });
    const month = previousRange({ from: "2026-11-01", to: friday }, "month");
    assert.deepEqual(month, { from: "2026-10-05", to: "2026-10-31" });
    assert.equal(rangeLength(month), 27);
    const week = previousRange({ from: "2026-11-23", to: friday }, "week");
    assert.deepEqual(week, { from: "2026-11-16", to: "2026-11-20" });
    assert.equal(rangeLength(week), 5);
  });
  test("describes the comparison in words", () => {
    assert.equal(describePrevious({ from: friday, to: friday }, "today"), "yesterday");
    assert.equal(describePrevious({ from: "2026-11-01", to: friday }, "month"), "the 27 days before");
    assert.equal(describePrevious({ from: friday, to: friday }, "custom"), "the day before");
  });
  test("default chart grouping by range length", () => {
    assert.equal(defaultGroup({ from: "2026-11-01", to: friday }), "day");
    assert.equal(defaultGroup({ from: "2026-08-01", to: friday }), "week");
    assert.equal(defaultGroup({ from: "2025-11-01", to: friday }), "month");
  });
});

describe("words", () => {
  test("ranges in plain words", () => {
    assert.equal(formatRange({ from: "2026-11-27", to: "2026-11-27" }), "Friday 27 November 2026");
    assert.equal(formatRange({ from: "2026-11-23", to: "2026-11-27" }), "Monday 23 – Friday 27 November 2026");
    assert.equal(formatRange({ from: "2026-10-31", to: "2026-11-27" }), "Saturday 31 October – Friday 27 November 2026");
    assert.equal(formatRange({ from: "2025-12-31", to: "2026-01-02" }), "Wednesday 31 December 2025 – Friday 2 January 2026");
    assert.equal(formatShortRange({ from: "2026-11-23", to: "2026-11-29" }), "23 – 29 Nov");
  });
  test("times in the restaurant's zone", () => {
    assert.equal(formatTime("2026-11-27T09:05:00Z", KHI), "2:05 pm");
    assert.equal(formatTime("2026-11-27T19:30:00Z", KHI), "12:30 am");
    assert.equal(formatHour(0), "12 am");
    assert.equal(formatHour(13), "1 pm");
  });
});

describe("numbers", () => {
  test("percent change needs a previous value", () => {
    assert.equal(percentChange(150, 100), 50);
    assert.equal(percentChange(50, 100), -50);
    assert.equal(percentChange(10, 0), null);
  });
  test("average bill", () => {
    assert.equal(averageBill(1000, 3), 333.33);
    assert.equal(averageBill(0, 0), 0);
  });
  test("nice axis ticks cover the maximum", () => {
    assert.deepEqual(niceTicks(9_300), [0, 2500, 5000, 7500, 10000]);
    assert.deepEqual(niceTicks(4), [0, 1, 2, 3, 4]);
    assert.deepEqual(niceTicks(0), [0]);
  });
  test("compact axis labels", () => {
    assert.equal(formatCompact(9_500), "9,500");
    assert.equal(formatCompact(12_000), "12K");
    assert.equal(formatCompact(1_250_000), "1.3M");
  });
});

describe("bill totals", () => {
  const orders = [
    { status: "served" as const, items: [{ quantity: 3, unit_price: 12.1 }, { quantity: 1, unit_price: 350 }] },
    { status: "cancelled" as const, items: [{ quantity: 2, unit_price: 450 }] },
    { status: "rejected" as const, items: [{ quantity: 1, unit_price: 200 }] },
    { status: "pending" as const, items: [{ quantity: 1, unit_price: 950 }] },
    { status: "served" as const, items: [{ quantity: 2, unit_price: 0.1 }] },
  ];
  test("line and order totals are exact to the cent", () => {
    assert.equal(lineTotal({ quantity: 3, unit_price: 12.1 }), 36.3);
    assert.equal(orderTotal(orders[0].items), 386.3);
  });
  test("only served orders are sales; cancelled and rejected apart; pending not counted", () => {
    assert.deepEqual(billTotals(orders), {
      sales: 386.5,
      items: 6,
      servedOrders: 2,
      cancelledValue: 1100,
      cancelledOrders: 2,
      openOrders: 1,
    });
  });
  test("an empty bill is all zeros", () => {
    assert.equal(billTotals([]).sales, 0);
  });
});

describe("reference search", () => {
  test("bill, order or either", () => {
    assert.deepEqual(parseRefSearch("B-12"), { kind: "bill", number: 12 });
    assert.deepEqual(parseRefSearch(" o 40 "), { kind: "order", number: 40 });
    assert.deepEqual(parseRefSearch("#7"), { kind: "any", number: 7 });
    assert.deepEqual(parseRefSearch("7"), { kind: "any", number: 7 });
  });
  test("anything else is not a reference", () => {
    assert.equal(parseRefSearch("biryani"), null);
    assert.equal(parseRefSearch("0"), null);
    assert.equal(parseRefSearch("99999999999"), null);
  });
});

describe("URL filters", () => {
  const today = "2026-11-27";
  test("defaults to today, newest first", () => {
    const q = parseInsightsQuery({}, today);
    assert.equal(q.preset, "today");
    assert.deepEqual(q.range, { from: today, to: today });
    assert.equal(q.sort, "time_desc");
    assert.equal(q.page, 1);
    assert.equal(insightsSearch(q), "");
  });
  test("custom range round-trips", () => {
    const q = parseInsightsQuery({ range: "custom", from: "2026-10-01", to: "2026-10-31", status: "completed", q: "B-5", page: "3" }, today);
    assert.deepEqual(q.range, { from: "2026-10-01", to: "2026-10-31" });
    assert.deepEqual(q.ref, { kind: "bill", number: 5 });
    assert.equal(insightsSearch(q), "?range=custom&from=2026-10-01&to=2026-10-31&status=completed&q=B-5&page=3");
  });
  test("an invalid custom range falls back to today", () => {
    for (const bad of [
      { from: "2026-11-10", to: "2026-11-01" },
      { from: "2026-11-01", to: "2026-12-31" },
      { from: "2026-02-30", to: "2026-03-01" },
      { from: "2010-01-01", to: "2026-11-01" },
    ]) {
      assert.equal(parseInsightsQuery({ range: "custom", ...bad }, today).preset, "today");
    }
  });
  test("unknown values are ignored", () => {
    const q = parseInsightsQuery({ range: "forever", group: "hour", status: "paid", sort: "random", page: "-2" }, today);
    assert.equal(q.preset, "today");
    assert.equal(q.group, "day");
    assert.equal(q.status, null);
    assert.equal(q.sort, "time_desc");
    assert.equal(q.page, 1);
  });
});

describe("CSV for Excel", () => {
  test("formula-looking text is neutralised", () => {
    assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
    assert.equal(csvCell("+92 300"), "'+92 300");
    assert.equal(csvCell("-5"), "'-5");
    assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
    assert.equal(csvCell("\tx"), "'\tx");
  });
  test("numbers stay numbers, text is quoted only when needed", () => {
    assert.equal(csvCell(-5), "-5");
    assert.equal(csvCell(1850.5), "1850.5");
    assert.equal(csvCell("Chicken Karahi (Half)"), "Chicken Karahi (Half)");
    assert.equal(csvCell("Tea, sweet"), "\"Tea, sweet\"");
    assert.equal(csvCell(null), "");
  });
  test("BOM and CRLF", () => {
    const csv = toCsv(["Item", "Qty"], [["Chai", 2]]);
    assert.equal(csv, "﻿Item,Qty\r\nChai,2\r\n");
  });
});
