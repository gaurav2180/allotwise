// Expected listing gain, from subscription.
//
// No source publishes grey market premiums any more (SEBI's advisory of 16 Dec
// 2026), so the listing gain is estimated instead from what is public: how
// many times an issue was subscribed. Across 1,057 listings from 2024 to 2026
// that alone ranks listing gains well (Spearman 0.74 mainboard, 0.69 SME):
// mainboard issues subscribed 30-100x listed at a median +15%, 100-200x at
// +34%, and none above 100x listed at a loss.
//
// The estimate is what past issues like this one did: the K past listings on
// the same board whose subscription was nearest (on a log scale, so 2x is as
// far from 4x as 100x is from 200x), and the middle half of their gains. It is
// an estimate, labelled as one, and never a premium.
//
// While bidding is open the estimate uses the subscription so far, and says so
// (`final` false, `closesToday`). Most institutional bids come on the last day,
// so an early figure can understate the final one many times over: an issue at
// 2x on day one can close at 200x. The screens say this in words beside it.

export const NEIGHBOURS = 40;
export const MIN_HISTORY = 20;

const IST_MS = 5.5 * 60 * 60 * 1000;

/** Today's date in India, where the market's dates are. */
export function istToday(now = new Date()) {
  return new Date(now.getTime() + IST_MS).toISOString().slice(0, 10);
}

function quantile(sorted, p) {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * The expected listing gain for one issue, or null when there is nothing
 * honest to say: bidding not yet open, already listed, no subscription
 * figure, or too little history for its board.
 *
 * `ipo`: { board, status, closeDate, subscription, listingPrice }.
 * `history`: past listings, { board, subscription, listingGainPct }.
 */
export function estimateListingGain(ipo, history, { now = new Date() } = {}) {
  if (!ipo || ipo.listingPrice != null || ipo.status === 'listed') return null;
  const subscription = Number(ipo.subscription);
  if (!Number.isFinite(subscription) || subscription <= 0) return null;

  const today = istToday(now);
  if (ipo.status !== 'open' && ipo.status !== 'closed') return null;
  const closed = ipo.status === 'closed' || (ipo.closeDate != null && ipo.closeDate < today);
  const closesToday = !closed && ipo.closeDate === today;

  const pool = (history ?? []).filter(
    (h) => h.board === ipo.board && Number.isFinite(h.subscription) && h.subscription > 0 && Number.isFinite(h.listingGainPct)
  );
  if (pool.length < MIN_HISTORY) return null;

  const x = Math.log(subscription);
  const nearest = pool
    .map((h) => ({ h, d: Math.abs(Math.log(h.subscription) - x) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, NEIGHBOURS)
    .map((n) => n.h);

  const gains = nearest.map((h) => h.listingGainPct).sort((a, b) => a - b);
  const subs = nearest.map((h) => h.subscription);
  return {
    low: round1(quantile(gains, 0.25)),
    median: round1(quantile(gains, 0.5)),
    high: round1(quantile(gains, 0.75)),
    // Share of those issues that listed below their issue price.
    lossShare: Math.round((gains.filter((g) => g < 0).length / gains.length) * 100) / 100,
    sample: gains.length,
    // The subscription range the comparison issues span, so the basis can be
    // stated in words ("40 SME issues subscribed 120x to 260x").
    similarSubscription: [round1(Math.min(...subs)), round1(Math.max(...subs))],
    subscription,
    // False while bidding is open: the subscription, and with it the
    // estimate, can still rise a lot, most of all on the last day.
    final: closed,
    closesToday,
    basis: 'subscription',
  };
}
