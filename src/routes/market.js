import { Router } from 'express';
import {
  listMarketIpos,
  getMarketIpoBySlug,
  registrarSlugForMarket,
  getDaywise,
  saveDaywise,
  listListingHistory,
  getGmpHistory,
} from '../db/index.js';
import { estimateListingGain } from '../lib/listingEstimate.js';
import { availableSources, mergeBySlug, source } from '../gmp/index.js';
import { alignLatest, daywiseFromReadings } from '../gmp/alignLatest.js';
import { registrarModuleFor } from '../lib/coverage.js';
import { logger } from '../lib/logger.js';
import { parseSlug } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';

export const marketRouter = Router();

const STATUSES = new Set(['upcoming', 'open', 'closed', 'listed', 'unknown']);
const BOARDS = new Set(['mainboard', 'sme']);

const attribution = availableSources.map((s) => s.attribution);

function parseFilters(query) {
  const filters = {};
  if (query.status !== undefined) {
    const s = String(query.status).toLowerCase();
    if (!STATUSES.has(s)) throw badRequest('STATUS_INVALID', `status must be one of ${[...STATUSES].join(', ')}.`);
    filters.status = s;
  }
  if (query.board !== undefined) {
    const b = String(query.board).toLowerCase();
    if (!BOARDS.has(b)) throw badRequest('BOARD_INVALID', 'board must be mainboard or sme.');
    filters.board = b;
  }
  if (query.source !== undefined) filters.source = String(query.source).toLowerCase();
  return filters;
}

// IPO calendar: every current issue with its premium and published facts.
marketRouter.get('/calendar', (req, res, next) => {
  try {
    const filters = parseFilters(req.query);
    const rows = listMarketIpos(filters);
    const ipos = filters.source ? rows : mergeBySlug(rows);
    const history = listListingHistory();
    res.json({
      count: ipos.length,
      filters,
      ipos: ipos.map((i) => {
        const link = registrarSlugForMarket(i.slug);
        return {
          slug: i.slug,
          name: i.name,
          board: i.board,
          status: i.status,
          openDate: i.openDate,
          closeDate: i.closeDate,
          allotmentDate: i.allotmentDate,
          listingDate: i.listingDate,
          priceBand: i.priceBand,
          lotSize: i.lotSize,
          issueSize: i.issueSize,
          // "NSE SME" / "BSE SME" from the table's badge; older mainboard rows
          // may carry "BSE, NSE" from the issue page; often null for new ones.
          listingExchanges: i.listingExchanges ?? null,
          gmp: i.gmp,
          estListingPrice: i.estListingPrice,
          estGainPct: i.estGainPct,
          subscription: i.subscription,
          subscriptionCategories: i.subscriptionCategories ?? null,
          source: i.source,
          gmpSource: i.gmpSource,
          sourceUpdatedAt: i.sourceUpdatedAt,
          logo: i.logo,
          listingPrice: i.listingPrice,
          // What past issues subscribed like this one gained on listing. Not a
          // premium: see src/lib/listingEstimate.js.
          listingEstimate: estimateListingGain(i, history),
          // inApp: whether we query this issue's registrar ourselves, so the app
          // can wait for it to publish rather than going by the date alone.
          allotment: link
            ? { available: true, ipo: link.registrar_slug }
            : { available: false, inApp: Boolean(registrarModuleFor(i.registrarName)) },
          // Where to check by hand when the in-app check is not available.
          registrar: i.registrarName || i.registrarUrl ? { name: i.registrarName, url: i.registrarUrl } : null,
        };
      }),
      attribution,
    });
  } catch (err) {
    next(err);
  }
});

const DAYWISE_FRESH_S = 15 * 60;
const refreshing = new Set();

async function refreshDaywise(row) {
  if (refreshing.has(row.slug)) return null;
  refreshing.add(row.slug);
  try {
    const { history } = await source.fetchIssue(row.sourcePath);
    // An empty table is the page no longer printing one, not a premium with
    // no history: keep what was saved, re-saved so its age restarts and the
    // page is not fetched again on every view.
    const kept = history.length ? history : (getDaywise(row.slug)?.points ?? []);
    saveDaywise(row.slug, kept);
    return kept;
  } catch (err) {
    logger.warn('daywise fetch failed', { slug: row.slug, message: err.message });
    return null;
  } finally {
    refreshing.delete(row.slug);
  }
}

/**
 * The source's own day-wise table for one issue — the same feed the headline
 * premium comes from. Served from the database, which the metadata sync fills
 * while it already has the page open, so the GMP page never waits on the
 * source. A copy older than 15 minutes is refreshed in the background; only an
 * issue never read before is fetched while the caller waits.
 */
async function daywise(row) {
  if (!row.sourcePath) return [];
  const stored = getDaywise(row.slug);
  if (stored) {
    if (stored.ageSeconds > DAYWISE_FRESH_S) refreshDaywise(row);
    return stored.points;
  }
  return (await refreshDaywise(row)) ?? [];
}

/**
 * The source's day-wise table as far as it was saved, then the days after it
 * built from our own readings (see daywiseFromReadings): the table stopped at
 * 16 Dec 2026 for issues quoted across that date.
 */
async function daywiseOrReadings(row) {
  const points = await daywise(row);
  const last = points.at(-1)?.date ?? '';
  const later = daywiseFromReadings(getGmpHistory(row.slug, { source: row.source, limit: 500 }), row).filter(
    (p) => p.date > last
  );
  if (!later.length) return points;
  const joined = [...points, ...later];
  // The first day from our readings moves on from the table's last day.
  const at = points.length;
  if (at > 0) joined[at] = { ...joined[at], change: Math.round((joined[at].gmp - joined[at - 1].gmp) * 100) / 100 };
  return joined;
}

// GMP list, or a single IPO's GMP with its day-wise history when ?ipo=<slug>.
marketRouter.get('/gmp', async (req, res, next) => {
  try {
    if (req.query.ipo !== undefined) {
      const slug = parseSlug(req.query.ipo);
      const rows = getMarketIpoBySlug(slug);
      if (rows.length === 0) {
        return res.status(404).json({ error: { code: 'IPO_NOT_FOUND', message: `No GMP data for "${slug}".` } });
      }
      const [row] = mergeBySlug(rows);
      return res.json({
        slug,
        name: row.name,
        gmp: rows.map((r) => ({
          value: r.gmp,
          trend: r.gmpTrend,
          estListingPrice: r.estListingPrice,
          estGainPct: r.estGainPct,
          source: r.source,
          sourceUpdatedAt: r.sourceUpdatedAt,
        })),
        // Today's point follows the live premium, so the history ends on the
        // same figure the list and the headline show.
        daywise: alignLatest(await daywiseOrReadings(row), row),
        source: row.source,
        attribution,
      });
    }

    const filters = parseFilters(req.query);
    const rows = listMarketIpos(filters);
    const ipos = filters.source ? rows : mergeBySlug(rows);
    const history = listListingHistory();
    res.json({
      count: ipos.length,
      filters,
      sources: availableSources,
      gmp: ipos.map((i) => ({
        slug: i.slug,
        name: i.name,
        board: i.board,
        status: i.status,
        gmp: i.gmp,
        trend: i.gmpTrend,
        priceBand: i.priceBand,
        estListingPrice: i.estListingPrice,
        estGainPct: i.estGainPct,
        listingEstimate: estimateListingGain(i, history),
        source: i.source,
        sourceUpdatedAt: i.sourceUpdatedAt,
      })),
      attribution,
    });
  } catch (err) {
    next(err);
  }
});

// Everything known about one IPO in a single call.
marketRouter.get('/ipo/:slug', (req, res, next) => {
  try {
    const slug = parseSlug(req.params.slug);
    const rows = getMarketIpoBySlug(slug);
    if (rows.length === 0) throw notFound('IPO_NOT_FOUND', `No IPO known with slug "${slug}".`);
    const [primary] = mergeBySlug(rows);
    const link = registrarSlugForMarket(slug);

    res.json({
      slug,
      name: primary.name,
      board: primary.board,
      status: primary.status,
      timeline: {
        openDate: primary.openDate,
        closeDate: primary.closeDate,
        allotmentDate: primary.allotmentDate,
        refundDate: primary.refundDate,
        listingDate: primary.listingDate,
      },
      details: {
        priceBand: primary.priceBand,
        issueSize: primary.issueSize,
        lotSize: primary.lotSize,
        listingExchanges: primary.listingExchanges,
      },
      gmp: rows.map((r) => ({
        value: r.gmp,
        trend: r.gmpTrend,
        estListingPrice: r.estListingPrice,
        estGainPct: r.estGainPct,
        source: r.source,
        sourceUpdatedAt: r.sourceUpdatedAt,
      })),
      subscription: primary.subscription !== null ? { overall: primary.subscription, source: primary.source } : null,
      listingPrice: primary.listingPrice ?? null,
      listingEstimate: estimateListingGain(primary, listListingHistory()),
      allotment: link ? { available: true, ipo: link.registrar_slug } : { available: false },
      attribution,
    });
  } catch (err) {
    next(err);
  }
});
