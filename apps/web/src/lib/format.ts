/** Display helpers. Money comes from the gateway in USD; we show ₹ at ROUTY_USD_INR (C15). */

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = new Intl.NumberFormat("en-IN");

/** ₹ with Indian grouping: whole rupees from ₹100, paise below. Falls back to $ without a rate. */
export function formatMoney(usd: number, usdInr: number | null): string {
  if (!usdInr) return usd2.format(usd);
  const inr = usd * usdInr;
  return (Math.abs(inr) >= 100 ? inr0 : inr2).format(inr);
}

export function formatCount(n: number): string {
  return count.format(n);
}

/** ROUTY_USD_INR as a number, or null if unset or invalid. */
export function parseUsdInr(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n > 0 ? n : null;
}

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const dayTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

/** "17 Dec 2026", in IST. */
export function formatDay(iso: string): string {
  return day.format(new Date(iso));
}

/** "17 Dec, 2:32 pm", in IST. */
export function formatDayTime(iso: string): string {
  return dayTime.format(new Date(iso)).replace(/\b(AM|PM)\b/, (m) => m.toLowerCase());
}
