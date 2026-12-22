#!/usr/bin/env node
// Fills market_ipos from the one market source's live table: which IPOs exist,
// their premium, price, lot, issue size, subscription, dates and debut price.
//
// Runs every 15 min (SCHEDULER_GMP_MS), as often as the source's premiums are
// worth re-reading. Upserts by
// (source, slug) and records a history point whenever the premium moves.

import { fetchAll } from '../src/gmp/index.js';
import { fetchSubscription, fetchPerformance } from '../src/gmp/investorgain.js';
import {
  upsertMarketIpo,
  updateMarketMeta,
  recordSyncRun,
  clearStaleGmp,
  dropSupersededMarketRows,
  listMarketIpos,
  saveSubscriptionCategories,
  saveListingHistory,
  listingHistoryState,
} from '../src/db/index.js';
import { logger } from '../src/lib/logger.js';
import { reportIncidents } from '../src/lib/alerts.js';
import { buzzIncidents } from '../src/gmp/health.js';
import { fetchBands, fillPremiums } from '../src/gmp/ipowatch.js';

const capOf = (band) => {
  const ns = [...String(band ?? '').replace(/,/g, '').matchAll(/\d+(?:\.\d+)?/g)].map(Number);
  return ns.length ? Math.max(...ns) : null;
};

/**
 * When InvestorGain's premiums are blank across the board, IPO Watch's stand
 * in (src/gmp/ipowatch.js), so Buzz does not vanish while the source is fixed.
 * The alert still goes out: this is a stopgap, not a fix.
 */
async function standbyPremiums(records) {
  try {
    return fillPremiums(records, await fetchBands(), { capOf });
  } catch (err) {
    logger.warn('standby premiums not available', { message: err.message });
    return 0;
  }
}

/**
 * Times subscribed by category (retail, sHNI, bHNI, QIB…) for each current
 * issue, from the source's live subscription report. Joined to issues by the
 * source's own issue id, the number ending both of its paths for an issue, so
 * a name spelt differently in the two reports cannot misplace a figure. A
 * failure here costs only these figures, never the premiums above.
 */
async function syncSubscriptionCategories() {
  try {
    const rows = await fetchSubscription();
    const byId = new Map();
    for (const ipo of listMarketIpos()) {
      const id = String(ipo.sourcePath ?? '').match(/\/(\d+)\/?$/)?.[1];
      if (id) byId.set(id, ipo.slug);
    }
    const updatedAt = new Date().toISOString();
    let saved = 0;
    for (const { issueId, name, ...categories } of rows) {
      const slug = byId.get(issueId);
      if (slug) saved += saveSubscriptionCategories(slug, { ...categories, updatedAt });
    }
    return saved;
  } catch (err) {
    logger.warn('subscription categories not refreshed', { message: err.message });
    return 0;
  }
}

/**
 * Past listings for the expected listing gain (src/lib/listingEstimate.js):
 * the performance report per board and year. Three years the first time, then
 * the current year again at most every 12 hours -- one listing a day at most
 * changes it. Like the categories above, a failure costs only this.
 */
const HISTORY_YEARS = 3;
const HISTORY_REFRESH_HOURS = 12;
const HISTORY_BACKFILLED = { mainboard: 150, sme: 300 };

async function syncListingHistory(now = new Date()) {
  const state = listingHistoryState();
  const year = now.getUTCFullYear();
  const jobs = [];
  for (const board of ['mainboard', 'sme']) {
    const s = state[board];
    if (!s || s.count < HISTORY_BACKFILLED[board]) {
      for (let y = year; y > year - HISTORY_YEARS; y--) jobs.push({ board, year: y });
    } else if (s.ageHours >= HISTORY_REFRESH_HOURS) {
      jobs.push({ board, year });
      // Early January, last year's final listings may have come in since.
      if (now.getUTCMonth() === 0 && now.getUTCDate() <= 7) jobs.push({ board, year: year - 1 });
    }
  }
  let saved = 0;
  for (const job of jobs) {
    try {
      saved += saveListingHistory(await fetchPerformance(job));
    } catch (err) {
      logger.warn('listing history not refreshed', { ...job, message: err.message });
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return saved;
}

async function main() {
  try {
    const { records, sources } = await fetchAll();

    // Decided before anything is saved, so the standby figures are what get
    // written and recorded in the premium history.
    const buzz = buzzIncidents(records, sources);
    const standby = buzz.size ? await standbyPremiums(records) : 0;

    let inserted = 0;
    let updated = 0;
    for (const rec of records) {
      const { action } = upsertMarketIpo(rec);
      if (action === 'inserted') inserted++;
      else if (action === 'updated') updated++;

      updateMarketMeta(rec.slug, {
        issueSize: rec.issueSize,
        lotSize: rec.lotSize,
        allotmentDate: rec.allotmentDate,
        listingDate: rec.listingDate,
        listingPrice: rec.listingPrice,
        listingExchanges: rec.listingExchanges,
        sourcePath: rec.sourcePath,
        subscription: rec.subscription,
        registrarUrl: rec.registrarUrl,
        registrarName: rec.registrarName,
      });
    }

    for (const s of sources) {
      recordSyncRun({
        registrar: `gmp:${s.id}`,
        source: s.id,
        seen: s.count ?? 0,
        inserted: s.ok ? undefined : 0,
        ok: s.ok,
        error: s.error ?? null,
      });
    }

    // Rows that have dropped off the live table keep their facts but lose their
    // premium: nothing updates it any more. Guarded on a successful fetch -- an
    // empty list here would clear the table.
    const allOk = sources.every((s) => s.ok);
    const staleCleared = allOk ? clearStaleGmp(records.map((r) => r.slug)) : 0;
    // A renamed issue lands under a new slug; the old row is the same issue.
    const superseded = allOk ? dropSupersededMarketRows(records) : 0;
    const subscribed = await syncSubscriptionCategories();
    const pastListings = await syncListingHistory();

    logger.info('gmp sync complete', {
      seen: records.length,
      inserted,
      updated,
      quoted: records.filter((r) => r.gmp !== null).length,
      standby,
      staleCleared,
      superseded,
      subscribed,
      pastListings,
      source: sources.map((s) => `${s.id}:${s.ok ? s.count : 'FAIL'}`).join(','),
    });
    // Sent once when Buzz goes blank, once more when it comes back.
    if (allOk) {
      if (buzz.size) {
        logger.warn('buzz blank', { seen: records.length, standby });
        for (const [k, text] of buzz) {
          buzz.set(k, `${text} ${standby ? `Showing IPO Watch's premium for ${standby} issues meanwhile.` : 'No standby premium was available either.'}`);
        }
      }
      await reportIncidents(buzz, { stateKey: 'gmp-incidents' });
    }
    if (sources.some((s) => !s.ok)) process.exitCode = 1;
  } catch (err) {
    logger.error('gmp sync failed', { message: err.message });
    process.exitCode = 1;
  }
}

main();
