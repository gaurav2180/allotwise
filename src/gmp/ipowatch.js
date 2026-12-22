import { config } from '../config.js';

// Full price bands for current issues, from IPO Watch's home page.
//
// InvestorGain's table prints only the cap ("425"), and since 16 Dec 2026 its
// issue pages and current-IPO report are drawn in the browser, so the floor
// ("₹404 to ₹425") was no longer read anywhere. IPO Watch serves its current
// list in the page itself: each issue's name, board, status, issue price and
// band as data (`"initialIpos":[{"name":…,"priceBand":"₹404.00 - ₹425.00"}]`).
// One request covers every open and upcoming issue. Its robots.txt allows the
// home page.
//
// Only the band is taken, and only where its cap equals InvestorGain's price
// for the same issue (see sync-metadata.js), so a mismatched name can never put
// another issue's band on a row.

export const URL = 'https://ipowatch.in/';

function payloadText(html) {
  let s = html;
  for (let i = 0; i < 2; i++) {
    s = s
      .replace(/\\\\/g, '\\')
      .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\"/g, '"')
      .replace(/\\\//g, '/');
  }
  return s;
}

const num = (s) => {
  const n = Number(String(s ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** "₹404.00" -> "404", "₹102.50" -> "102.5". */
const rupees = (n) => String(Number(n.toFixed(2)));

/**
 * Words that differ between trackers' spellings of one issue's name: "NDR
 * InvIT Trust" against "NDR InvIT", "Ltd" against "Limited", "IPO" suffixes.
 */
export function nameKey(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/\b(ipo|sme|ltd|limited|pvt|private|the|india|trust|invit|reit)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

/** Every issue on the page with a band: name, board, status, band, cap. */
export function parseBands(html) {
  const out = new Map();
  const text = payloadText(html);
  for (const m of text.matchAll(/\{"id":\d+,"slug":"[^"]*","name":"[^"]*"[^{}]*?"priceBand":"[^"]*"[^{}]*\}/g)) {
    const o = m[0];
    const name = o.match(/"name":"([^"]*)"/)?.[1]?.trim();
    const raw = o.match(/"priceBand":"([^"]*)"/)?.[1] ?? '';
    if (!name || out.has(nameKey(name))) continue;
    const range = raw.match(/₹\s*([\d,.]+)\s*(?:-|–|to)\s*₹?\s*([\d,.]+)/);
    const fixed = !range && raw.match(/^\s*₹\s*([\d,.]+)\s*$/);
    const low = num(range?.[1] ?? fixed?.[1]);
    const high = num(range?.[2] ?? fixed?.[1]);
    if (!low || !high || low > high) continue; // "TBA"
    out.set(nameKey(name), {
      name,
      board: o.match(/"type":"([^"]*)"/)?.[1] ?? null,
      status: o.match(/"issueStatus":"([^"]*)"/)?.[1] ?? null,
      priceBand: low === high ? `₹${rupees(low)}` : `₹${rupees(low)} to ₹${rupees(high)}`,
      cap: high,
    });
  }
  return out;
}

export async function fetchBands() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.gmp.timeoutMs);
  try {
    const res = await fetch(URL, {
      headers: { 'User-Agent': config.gmp.userAgent, Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`IPO Watch fetch failed: HTTP ${res.status}`);
    const bands = parseBands(await res.text());
    if (!bands.size) throw new Error('IPO Watch page parsed to no price bands');
    return bands;
  } finally {
    clearTimeout(timer);
  }
}
