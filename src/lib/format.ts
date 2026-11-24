// Money is shown as "<symbol><amount>". The symbol always comes from the restaurant row.
export function formatMoney(symbol: string, value: number | string): string {
  const amount = typeof value === "string" ? Number(value) : value;
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
