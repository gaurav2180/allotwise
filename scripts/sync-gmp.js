#!/usr/bin/env node
// Fills market_ipos from the one market source's live table: which IPOs exist,
// their premium, price, lot, issue size, subscription, dates and debut price.
//
// Run every 30-60 min; GMP does not move faster than that. Upserts by
// (source, slug) and records a history point whenever the premium moves.

import { fetchAll } from '../src/gmp/index.js';
import { fetchSubscription } from '../src/gmp/investorgain.js';
import {
  upsertMarketIpo,
  updateMarketMeta,
  recordSyncRun,
  clearStaleGmp,
  dropSupersededMarketRows,
  listMarketIpos,
  saveSubscriptionCategories,
} from '../src/db/index.js';
import { logger } from '../src/lib/logger.js';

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

async function main() {
  try {
    const { records, sources } = await fetchAll();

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

    logger.info('gmp sync complete', {
      seen: records.length,
      inserted,
      updated,
      quoted: records.filter((r) => r.gmp !== null).length,
      staleCleared,
      superseded,
      subscribed,
      source: sources.map((s) => `${s.id}:${s.ok ? s.count : 'FAIL'}`).join(','),
    });
    if (sources.some((s) => !s.ok)) process.exitCode = 1;
  } catch (err) {
    logger.error('gmp sync failed', { message: err.message });
    process.exitCode = 1;
  }
}

main();
