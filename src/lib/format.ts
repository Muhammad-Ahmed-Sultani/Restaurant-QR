// Money is shown as "<symbol><amount>". The symbol always comes from the restaurant row.
export function formatMoney(symbol: string, value: number | string): string {
  const amount = typeof value === "string" ? Number(value) : value;
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// Customer-facing price: thousands separators, decimals only when the amount
// has them ("Rs 1,850", "$12.50"). A space follows a symbol that ends in a letter.
export function formatPrice(symbol: string, value: number): string {
  const whole = Math.round(value * 100) % 100 === 0;
  const amount = value.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const gap = /\p{L}$/u.test(symbol) ? " " : "";
  return `${symbol}${gap}${amount}`;
}
