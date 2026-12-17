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
  return lowerAmPm(dayTime.format(new Date(iso)));
}

const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const lowerAmPm = (s: string) => s.replace(/\b(AM|PM|am|pm)\b/, (m) => m.toLowerCase()).replace(/\u202f/g, " ");

/** "2:32 pm", in IST. */
export function formatTimeIST(iso: string): string {
  return lowerAmPm(time.format(new Date(iso)));
}

/** Chart labels in IST: "21 Dec" for day buckets, "21 Dec, 2:30 pm" for hour buckets. */
export function formatBucketIST(iso: string, bucket: "hour" | "day"): string {
  return bucket === "day" ? day.format(new Date(iso)).replace(/ \d{4}$/, "") : lowerAmPm(dayTime.format(new Date(iso)));
}

/** A 0–1 fraction as a percentage: "38%", or one decimal below 10% ("0.6%"). */
export function formatPct(fraction: number): string {
  const p = fraction * 100;
  if (p === 0) return "0%";
  return p < 10 ? `${Number(p.toFixed(1))}%` : `${Math.round(p)}%`;
}
