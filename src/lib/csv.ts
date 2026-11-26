// CSV that opens correctly in Excel (SRS A-06 download).
//   * UTF-8 with a byte-order mark, so Excel shows symbols such as "₨" or "€".
//   * CRLF line ends; fields with a comma, quote or line break are quoted.
//   * Text that Excel would run as a formula (starts with = + - @, tab or CR)
//     gets a leading apostrophe, so it is shown as plain text. Numbers stay
//     numbers so Excel can add them up.

const FORMULA_START = /^[=+\-@\t\r]/;

export type CsvValue = string | number | null | undefined;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = value;
  if (FORMULA_START.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(header: string[], rows: CsvValue[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
