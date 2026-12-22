import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Indian grouping: 1,23,456 rather than 123,456. */
export function inr(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-IN");
}

export function signedPct(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n) || n === 0) return "0.00%";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

/**
 * The registrar reports subscription as a multiple. Below 10x two decimals are
 * meaningful; above it they are noise on a number people read at a glance.
 */
export function times(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n < 10 ? `${n.toFixed(2)}x` : `${Math.round(n)}x`;
}

/**
 * Issue price for a narrow column: "₹408 to ₹429 Per Share" -> "₹408–₹429".
 *
 * Both ends carry the rupee sign — dropping the second one saved a few pixels
 * but read as a range of bare numbers, and the detail panel spells it out in
 * full, so the two views disagreed. The dash stays unspaced to keep it inside
 * the ~96px column; the widest real band is nine characters. A fixed-price
 * issue carries one figure and renders as-is. Null when the source holds no
 * real number (the calendar writes a bare "₹-" for an unannounced band), so the
 * caller can fall back rather than print a dash with a currency sign glued to
 * it.
 */
/** Highest number in a price band string — the cap, which applications are priced at. */
export function capPrice(band: string | null | undefined): number | null {
  if (!band) return null;
  const nums = [...String(band).matchAll(/([\d,]+(?:\.\d+)?)/g)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.max(...nums) : null;
}

/**
 * Estimated profit on one lot: lot size times the premium. The same figure
 * InvestorGain and IPOwiz print as "Est. Profit", so it can be checked against them.
 */
export function estProfitPerLot(lotSize: number | null | undefined, gmp: number | null | undefined): number | null {
  if (!lotSize || lotSize <= 0 || gmp === null || gmp === undefined) return null;
  return Math.round(lotSize * gmp * 100) / 100;
}

/**
 * The expected listing gain as a percentage, before listing: the premium's
 * when a source quotes one, else the subscription-based estimate's median.
 * `kind` says which, so a screen can label it honestly.
 */
export function expectedGain(r: {
  gmp: number | null;
  estGainPct: number | null;
  listingEstimate?: { median: number } | null;
}): { pct: number | null; kind: "gmp" | "estimate" | null } {
  if (r.gmp !== null) return { pct: r.estGainPct, kind: "gmp" };
  if (r.listingEstimate) return { pct: r.listingEstimate.median, kind: "estimate" };
  return { pct: null, kind: null };
}

/**
 * A whole, signed percent: "+16%", "−3%", "0%". For estimates, whose spread is
 * several points wide, so decimals would claim a precision they do not have.
 */
export function wholePct(n: number): string {
  const r = Math.round(n);
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r)}%`;
}

/** A gain range for a narrow cell: "+7% to +28%". */
export function pctRange(low: number, high: number): string {
  return `${wholePct(low)} to ${wholePct(high)}`;
}

/**
 * Expected profit on one lot from a percentage gain on the cap price: what
 * `estProfitPerLot` gives from a premium, for the subscription-based estimate.
 */
export function profitPerLotFromPct(
  lotSize: number | null | undefined,
  priceBand: string | null | undefined,
  pct: number | null | undefined
): number | null {
  const price = capPrice(priceBand);
  if (!lotSize || lotSize <= 0 || !price || pct === null || pct === undefined) return null;
  // Whole rupees: the estimate is several points wide, so paise mean nothing.
  return Math.round((lotSize * price * pct) / 100);
}

/**
 * The profit per lot to show before listing: from the premium when there is
 * one, else from the estimate's median.
 */
export function expectedProfitPerLot(r: {
  lotSize: number | null;
  priceBand: string | null;
  gmp: number | null;
  listingEstimate?: { median: number } | null;
}): number | null {
  if (r.gmp !== null) return estProfitPerLot(r.lotSize, r.gmp);
  return profitPerLotFromPct(r.lotSize, r.priceBand, r.listingEstimate?.median);
}

/**
 * What one lot actually gained (or lost) on listing: lot size times the move
 * from the issue price to the price it listed at. The realised counterpart of
 * `estProfitPerLot`, which is only a forecast until the issue lists.
 */
export function listingGainPerLot(
  lotSize: number | null | undefined,
  listing: { price: number; issuePrice: number } | null | undefined
): number | null {
  if (!lotSize || lotSize <= 0 || !listing) return null;
  return Math.round(lotSize * (listing.price - listing.issuePrice) * 100) / 100;
}

/**
 * The board as a row shows it: the SME platform when known ("NSE SME",
 * "BSE SME"), since that decides where the shares trade; "Mainboard" otherwise.
 */
export function boardLabel(ipo: { board: string; listingExchanges?: string | null }): string {
  if (ipo.board !== "sme") return "Mainboard";
  const ex = ipo.listingExchanges ?? "";
  if (/\bNSE\b/i.test(ex) && !/\bBSE\b/i.test(ex)) return "NSE SME";
  if (/\bBSE\b/i.test(ex) && !/\bNSE\b/i.test(ex)) return "BSE SME";
  return "SME";
}

const BUZZ_SOURCES: Record<string, string> = { investorgain: "InvestorGain", ipowatch: "IPO Watch" };

/**
 * Who the Buzz on these rows comes from, for the line under a list:
 * InvestorGain normally; IPO Watch while its standby figures are showing.
 */
export function buzzSourceNames(rows: { gmp: number | null; gmpSource?: string | null; source?: string }[]): string {
  const names = new Set<string>();
  for (const r of rows) {
    if (r.gmp === null) continue;
    names.add(BUZZ_SOURCES[r.gmpSource ?? r.source ?? ""] ?? "InvestorGain");
  }
  return names.size ? [...names].sort().join(" and ") : "InvestorGain";
}

export function formatPriceBand(band: string | null | undefined): string | null {
  if (!band) return null;
  const nums = [...band.matchAll(/([\d,]+(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, "")));
  const valid = nums.filter((n) => Number.isFinite(n) && n > 0);
  if (!valid.length) return null;

  const lo = valid[0];
  const hi = valid[valid.length - 1];
  return hi === lo ? `₹${inr(lo)}` : `₹${inr(lo)}–₹${inr(hi)}`;
}

/**
 * Issue size as a rupee amount in crores, or null.
 *
 * Only ever the amount a source actually published — never one derived from a
 * share count. The two are not interchangeable: Kanohar is "1,69,49,595 shares"
 * on IPO Watch and "₹1055.74 Crores" on IPO Ji, but multiplying that count by
 * the ₹632 cap gives ₹1071 Cr. The gap is real (anchor and reserved portions
 * price differently), so a computed figure would be quietly wrong on every row.
 *
 * Null when no source published an amount, so the caller shows a dash rather
 * than a share count dressed up as money.
 */
export function formatIssueSize(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = String(raw)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^approx\.?\s*/i, "");

  // A composite issue ("₹92.5 Cr Fresh + 76.74 Lakh OFS") quotes an amount for
  // the fresh leg only — the offer-for-sale leg is in shares, priced at
  // whatever the book discovers. Reducing that to "₹92.5 Cr" would understate
  // the issue, so the composition is kept instead of a wrong single figure.
  if (/\+/.test(text) && /\bOFS\b|offer for sale/i.test(text)) {
    return text.replace(/crores?/gi, "Cr").replace(/\blakh\b/gi, "L");
  }

  const crore = text.match(/₹\s*([\d,]+(?:\.\d+)?)\s*(?:cr|crore|crores)\b/i)?.[1];
  return crore ? `₹${crore} Cr` : null;
}

/** Whether a raw issue-size string carries a published rupee amount. */
export const hasIssueAmount = (v: unknown): boolean =>
  /₹\s*[\d,]+(?:\.\d+)?\s*(?:cr|crore|crores)\b/i.test(String(v ?? ""));

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "2026-10-02" -> "2 Oct 2026". */
export function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  return `${d.getUTCDate()} ${month} ${d.getUTCFullYear()}`;
}

/**
 * Whether the issue's allotment date has arrived. Allotment is out on that day
 * whether or not Allotwise can query the registrar itself.
 */
export function allotmentOut(ipo: { allotmentDate?: string | null }, now = new Date()): boolean {
  return Boolean(ipo.allotmentDate && ipo.allotmentDate <= localDate(now));
}

/**
 * Days after its allotment date that an issue whose registrar we check
 * ourselves may stay awaited, if that registrar never shows it. A backstop
 * for an issue filed under a name we fail to match, not the normal path.
 */
export const REGISTRAR_GRACE_DAYS = 3;

/**
 * Whether an issue belongs with the published results rather than the ones
 * still awaited.
 *
 * Published means the registrar actually has it (`allotment.available`), or
 * the issue has listed. The allotment date alone is not enough: registrars
 * publish some time after it -- in the evening, or a day or more late for the
 * largest issues -- and an issue shown as allotted before then offers a check
 * that can only come back empty. So an issue at a registrar we check ourselves
 * stays awaited until that registrar shows it, for up to
 * REGISTRAR_GRACE_DAYS after the date. One whose registrar we can only link
 * to counts as out the day after its date, since nothing here could ever see
 * it arrive.
 */
export function allotmentPublished(
  ipo: {
    allotmentDate?: string | null;
    allotment: { available: boolean; inApp?: boolean };
    listedOn?: string | null;
    listing?: unknown;
  },
  now = new Date()
): boolean {
  if (ipo.allotment.available || ipo.listedOn || ipo.listing) return true;
  if (!ipo.allotmentDate) return false;
  const today = localDate(now);
  if (ipo.allotmentDate >= today) return false;
  if (!ipo.allotment.inApp) return true;
  const sinceDue = daysUntil(ipo.allotmentDate, now);
  return sinceDue !== null && -sinceDue > REGISTRAR_GRACE_DAYS;
}

/** Due, not yet published by a registrar we check: the date has passed. */
export function allotmentOverdue(
  ipo: { allotmentDate?: string | null; allotment: { available: boolean; inApp?: boolean }; listedOn?: string | null; listing?: unknown },
  now = new Date()
): boolean {
  return !allotmentPublished(ipo, now) && Boolean(ipo.allotmentDate && ipo.allotmentDate < localDate(now));
}

/**
 * The reader's own calendar date, as YYYY-MM-DD. Not `toISOString`, which is
 * UTC: for anyone in India that is still yesterday until 5:30 in the morning,
 * so an allotment due today would have read as "tomorrow" overnight.
 */
/**
 * A link to one IPO in the app's list: the list opens on its tab and page,
 * expands its row and scrolls to it. Used wherever an issue is named outside
 * the list, like the landing page.
 */
export function appIpoHref(slug: string): string {
  return `/app?ipo=${encodeURIComponent(slug)}`;
}

export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * "tomorrow (Thu, 9 Oct)", "in 3 days (Sun, 12 Oct)", or just "Fri, 16 Oct"
 * when it is further off — the relative word is the thing a reader wants
 * inside a week, and the date is the thing they want beyond it.
 */
export function describeAllotmentDate(iso: string, now = new Date()): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const dated = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((d.getTime() - today) / 86_400_000);
  if (days === 1) return `tomorrow (${dated})`;
  if (days > 1 && days <= 7) return `in ${days} days (${dated})`;
  return dated;
}

export type Phase = "upcoming" | "open" | "closed";

/**
 * The phase an issue is actually in, derived from its dates.
 *
 * The scraped `status` is only as fresh as the last sync, so an issue that
 * closed overnight still arrives marked "open" — which renders as the nonsense
 * "Closes yesterday". Dates do not go stale, so they win wherever they exist,
 * and `status` is the fallback when they are missing.
 */
export function derivePhase(
  ipo: { openDate?: string | null; closeDate?: string | null; status?: string },
  now = new Date()
): Phase {
  // The reader's date, like allotmentOut: UTC would keep an issue that closed
  // yesterday "open" until 5:30 in the morning in India.
  const today = localDate(now);
  if (ipo.closeDate && ipo.closeDate < today) return "closed";
  if (ipo.openDate && ipo.openDate > today) return "upcoming";
  if (ipo.openDate && ipo.openDate <= today) return "open";
  if (ipo.status === "upcoming" || ipo.status === "open" || ipo.status === "closed") {
    return ipo.status;
  }
  return "closed";
}

/** Whole days from today to an ISO date; negative once it is past. */
export function daysUntil(iso: string | null | undefined, now = new Date()): number | null {
  if (!iso) return null;
  const target = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(target)) return null;
  // The reader's calendar day, as everywhere else: in UTC "today" would still
  // be yesterday until 5:30 in the morning in India.
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/**
 * "Opens in 3d" reads faster than "Opens 7 Sept" when the decision is whether
 * to act today. Falls back to the absolute date past a week, where a countdown
 * stops being the more useful form.
 */
export function relativeDay(iso: string | null | undefined, now = new Date()): string | null {
  const d = daysUntil(iso, now);
  if (d === null) return null;
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d > 1 && d <= 7) return `in ${d}d`;
  if (d === -1) return "yesterday";
  return null;
}
