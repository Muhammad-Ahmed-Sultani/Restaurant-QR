// Pure logic for the owner's Insights page (SRS A-06): business dates, date
// ranges, the page's URL filters, reference numbers and bill totals.
// No Next.js or Supabase imports, so it runs in unit tests and scripts.
//
// Dates are business dates written as "YYYY-MM-DD" strings. Calendar maths on
// them uses UTC midnight, so neither the server's nor the browser's own time
// zone ever leaks in. Only businessDate() looks at a real instant, and it uses
// the restaurant's time zone explicitly.

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Longest range the database accepts (insights_scope: 1830 days apart). */
export const MAX_RANGE_DAYS = 1831;

// --- time zones and business dates ------------------------------------------------

export function isValidTimeZone(value: string): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Canonical spelling of a valid zone ("asia/karachi" -> "Asia/Karachi"). */
export function canonicalTimeZone(value: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
}

/** Wall-clock date and hour of an instant in a time zone. */
export function zonedParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
  };
}

/**
 * The business date an instant belongs to: local date in the restaurant's
 * zone, but before `startHour` it still counts as the previous day.
 * Same rule as public.insights_business_date() in the database.
 */
export function businessDate(instant: Date, timeZone: string, startHour: number): string {
  const { date, hour } = zonedParts(instant, timeZone);
  return hour < startHour ? addDays(date, -1) : date;
}

// --- calendar maths on "YYYY-MM-DD" -----------------------------------------------

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const toUtc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** Whole days from `a` to `b` (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(toUtc(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

// --- ranges -------------------------------------------------------------------------

export type DateRange = { from: string; to: string };
export type Preset = "today" | "yesterday" | "week" | "month" | "custom";
export const PRESETS: { value: Preset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "custom", label: "Custom range" },
];

/** Inclusive number of days in a range. */
export function rangeLength(range: DateRange): number {
  return daysBetween(range.from, range.to) + 1;
}

/** Today, yesterday, this week (from Monday) or this month, up to today. */
export function presetRange(preset: Exclude<Preset, "custom">, today: string): DateRange {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = addDays(today, -1);
      return { from: day, to: day };
    }
    case "week":
      return { from: addDays(today, 1 - isoWeekday(today)), to: today };
    case "month":
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

/**
 * The period the summary cards compare with, always the same length:
 * "This week" compares with the same weekdays of last week; every other
 * range with the days just before it.
 */
export function previousRange(range: DateRange, preset: Preset): DateRange {
  if (preset === "week") return { from: addDays(range.from, -7), to: addDays(range.to, -7) };
  const length = rangeLength(range);
  return { from: addDays(range.from, -length), to: addDays(range.from, -1) };
}

/** Default chart grouping for a range: days up to ~6 weeks, then weeks, then months. */
export function defaultGroup(range: DateRange): Group {
  const length = rangeLength(range);
  if (length <= 45) return "day";
  if (length <= 210) return "week";
  return "month";
}

// --- words -------------------------------------------------------------------------

// Names come from Intl, but the words are put together here: separators and
// commas differ between ICU versions, the order below does not.
const nameFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
const WEEKDAY_LONG = nameFormat({ weekday: "long" });
const WEEKDAY_SHORT = nameFormat({ weekday: "short" });
const MONTH_LONG = nameFormat({ month: "long" });
const MONTH_SHORT = nameFormat({ month: "short" });

function dateWords(date: string) {
  const d = new Date(toUtc(date));
  return {
    weekday: WEEKDAY_LONG.format(d),
    weekdayShort: WEEKDAY_SHORT.format(d),
    day: d.getUTCDate(),
    month: MONTH_LONG.format(d),
    monthShort: MONTH_SHORT.format(d),
    year: d.getUTCFullYear(),
  };
}

/** "Friday 27 November 2026" */
export function formatLongDate(date: string): string {
  const w = dateWords(date);
  return `${w.weekday} ${w.day} ${w.month} ${w.year}`;
}
/** "27 Nov" */
export function formatShortDate(date: string): string {
  const w = dateWords(date);
  return `${w.day} ${w.monthShort}`;
}
/** "27 Nov 2026" */
export function formatShortDateYear(date: string): string {
  const w = dateWords(date);
  return `${w.day} ${w.monthShort} ${w.year}`;
}
/** "Fri" */
export const formatWeekdayShort = (date: string) => dateWords(date).weekdayShort;
/** "Friday" */
export const formatWeekday = (date: string) => dateWords(date).weekday;
/** "November 2026" */
export function formatMonth(date: string): string {
  const w = dateWords(date);
  return `${w.month} ${w.year}`;
}

/**
 * A range in plain words:
 *   "Friday 27 November 2026"
 *   "Monday 23 – Friday 27 November 2026"
 *   "Saturday 31 October – Friday 27 November 2026"
 *   "Wednesday 31 December 2025 – Friday 2 January 2026"
 */
export function formatRange({ from, to }: DateRange): string {
  if (from === to) return formatLongDate(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const sameMonth = sameYear && from.slice(0, 7) === to.slice(0, 7);
  const w = dateWords(from);
  const start = sameMonth ? `${w.weekday} ${w.day}` : sameYear ? `${w.weekday} ${w.day} ${w.month}` : formatLongDate(from);
  return `${start} – ${formatLongDate(to)}`;
}

/** "27 Nov" / "23 – 27 Nov" / "31 Oct – 27 Nov", for chart buckets and compact labels. */
export function formatShortRange({ from, to }: DateRange): string {
  if (from === to) return formatShortDate(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} – ${formatShortDate(to)}`;
  return `${formatShortDate(from)} – ${formatShortDate(to)}`;
}

/** "the day before", "the 7 days before" ... how the comparison period reads. */
export function describePrevious(range: DateRange, preset: Preset): string {
  if (preset === "today") return "yesterday";
  if (preset === "week") return "the same days last week";
  const length = rangeLength(range);
  return length === 1 ? "the day before" : `the ${length} days before`;
}

/** Clock time of an instant in the restaurant's zone: "2:05 pm". Built by hand
 * so server and browser always print exactly the same text. */
export function formatTime(instant: string | Date, timeZone: string): string {
  const { hour, minute } = zonedParts(typeof instant === "string" ? new Date(instant) : instant, timeZone);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** "12 am", "5 am", "1 pm" for an hour 0-23. */
export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve} ${h < 12 ? "am" : "pm"}`;
}

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// --- numbers -----------------------------------------------------------------------

/** Percentage change, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function averageBill(sales: number, bills: number): number {
  return bills > 0 ? roundMoney(sales / bills) : 0;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Clean axis ticks from 0 up to at least `max` (about `count` steps). */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0];
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const ticks: number[] = [];
  for (let value = 0; value < max + step; value += step) {
    ticks.push(Math.round(value * 1e6) / 1e6);
    if (value >= max) break;
  }
  return ticks;
}

/** Axis label: full under 10,000, then 12K / 1.2M. */
export function formatCompact(value: number): string {
  if (Math.abs(value) < 10_000) return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (Math.abs(value) < 1_000_000) return `${Number((value / 1000).toFixed(1))}K`;
  return `${Number((value / 1_000_000).toFixed(1))}M`;
}

// --- reference numbers -------------------------------------------------------------

export const billRef = (n: number) => `B-${n}`;
export const orderRef = (n: number) => `O-${n}`;

export type RefSearch = { kind: "bill" | "order" | "any"; number: number };

/** "B-12", "b12", "O 40", "#7" or "7" -> what to look for; anything else -> null. */
export function parseRefSearch(input: string): RefSearch | null {
  const match = /^\s*([bo])?\s*[-#]?\s*(\d{1,9})\s*$/i.exec(input);
  if (!match) return null;
  const number = Number(match[2]);
  if (!Number.isSafeInteger(number) || number < 1 || number > 2_147_483_647) return null;
  const letter = match[1]?.toLowerCase();
  return { kind: letter === "b" ? "bill" : letter === "o" ? "order" : "any", number };
}

// --- bill totals (bill detail) ------------------------------------------------------

export type OrderStatusName = "pending" | "accepted" | "served" | "rejected" | "cancelled";
export type BillLine = { quantity: number; unit_price: number };
export type BillOrder = { status: OrderStatusName; items: BillLine[] };

/** Line total in cents, so sums never drift (12.10 * 3 = 36.30 exactly). */
const cents = (line: BillLine) => Math.round(line.unit_price * 100) * line.quantity;

export function lineTotal(line: BillLine): number {
  return cents(line) / 100;
}

export function orderTotal(items: BillLine[]): number {
  return items.reduce((sum, line) => sum + cents(line), 0) / 100;
}

/**
 * Totals of one bill. Only served orders are sales; cancelled and rejected
 * orders are counted apart; pending and accepted orders are not counted yet.
 */
export function billTotals(orders: BillOrder[]) {
  const sum = (status: OrderStatusName[]) =>
    orders.filter((o) => status.includes(o.status)).reduce((total, o) => total + Math.round(orderTotal(o.items) * 100), 0) / 100;
  const served = orders.filter((o) => o.status === "served");
  return {
    sales: sum(["served"]),
    items: served.reduce((n, o) => n + o.items.reduce((q, line) => q + line.quantity, 0), 0),
    servedOrders: served.length,
    cancelledValue: sum(["cancelled", "rejected"]),
    cancelledOrders: orders.filter((o) => o.status === "cancelled" || o.status === "rejected").length,
    openOrders: orders.filter((o) => o.status === "pending" || o.status === "accepted").length,
  };
}

export type BillStatus = "open" | "completed" | "cancelled";
export const BILL_STATUS_LABEL: Record<BillStatus, string> = {
  open: "Open",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const ORDER_STATUS_LABEL: Record<OrderStatusName, string> = {
  pending: "Waiting",
  accepted: "Being prepared",
  served: "Served",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

// --- the page's URL filters ---------------------------------------------------------

export type Group = "day" | "week" | "month";
export type BillSort = "time_desc" | "time_asc" | "amount_desc" | "amount_asc";
export const BILL_SORTS: { value: BillSort; label: string }[] = [
  { value: "time_desc", label: "Newest first" },
  { value: "time_asc", label: "Oldest first" },
  { value: "amount_desc", label: "Highest amount" },
  { value: "amount_asc", label: "Lowest amount" },
];

export type InsightsQuery = {
  preset: Preset;
  range: DateRange;
  group: Group;
  status: BillStatus | null;
  item: string | null;
  q: string;
  ref: RefSearch | null;
  sort: BillSort;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * Reads the page's search params. Anything missing or invalid falls back to
 * a safe default (Today, newest first, page 1), so a mistyped URL still shows
 * the page. A custom range must be valid, in order, not in the future and at
 * most MAX_RANGE_DAYS long; otherwise Today is shown.
 */
export function parseInsightsQuery(params: Params, today: string): InsightsQuery {
  let preset = (PRESETS.some((p) => p.value === one(params.range)) ? one(params.range) : "today") as Preset;
  let range: DateRange;
  if (preset === "custom") {
    const from = one(params.from);
    const to = one(params.to);
    const valid =
      isIsoDate(from) && isIsoDate(to) && from <= to && to <= today && rangeLength({ from, to }) <= MAX_RANGE_DAYS;
    if (valid) {
      range = { from, to };
    } else {
      preset = "today";
      range = presetRange("today", today);
    }
  } else {
    range = presetRange(preset, today);
  }

  const groupParam = one(params.group);
  const group = (["day", "week", "month"].includes(groupParam) ? groupParam : defaultGroup(range)) as Group;
  const statusParam = one(params.status);
  const status = (["open", "completed", "cancelled"].includes(statusParam) ? statusParam : null) as BillStatus | null;
  const item = one(params.item).slice(0, 200) || null;
  const q = one(params.q).trim().slice(0, 30);
  const sortParam = one(params.sort);
  const sort = (BILL_SORTS.some((s) => s.value === sortParam) ? sortParam : "time_desc") as BillSort;
  const pageNumber = Number(one(params.page));
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 100_000 ? pageNumber : 1;

  return { preset, range, group, status, item, q, ref: q ? parseRefSearch(q) : null, sort, page };
}

/** The URL search string for a query (defaults left out). */
export function insightsSearch(query: InsightsQuery): string {
  const params = new URLSearchParams();
  if (query.preset !== "today") params.set("range", query.preset);
  if (query.preset === "custom") {
    params.set("from", query.range.from);
    params.set("to", query.range.to);
  }
  if (query.group !== defaultGroup(query.range)) params.set("group", query.group);
  if (query.status) params.set("status", query.status);
  if (query.item) params.set("item", query.item);
  if (query.q) params.set("q", query.q);
  if (query.sort !== "time_desc") params.set("sort", query.sort);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `?${search}` : "";
}
