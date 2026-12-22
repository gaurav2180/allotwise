#!/usr/bin/env node
// Seeds the IPO -> company id mapping for Purva from the company list on its
// allotment page. Upserts and never deletes: the list is a rolling window.

import { upsertIpo, recordSyncRun } from '../src/db/index.js';
import { slugify } from '../src/lib/validate.js';
import { logger } from '../src/lib/logger.js';
import { fetchCompanies } from '../src/registrars/purva.js';

async function main() {
  try {
    const companies = await fetchCompanies();
    if (companies.length === 0) throw new Error('company list is empty');

    let inserted = 0;
    let updated = 0;
    for (const c of companies) {
      const { action } = upsertIpo({ slug: slugify(c.name), name: c.name, registrar: 'purva', registrarRef: c.id });
      if (action === 'inserted') inserted++;
      else if (action === 'updated') updated++;
    }
    recordSyncRun({ registrar: 'purva', source: 'company-list', seen: companies.length, inserted, updated, ok: true });
    logger.info('purva sync complete', { seen: companies.length, inserted, updated });
  } catch (err) {
    recordSyncRun({ registrar: 'purva', source: 'company-list', ok: false, error: err.message });
    logger.error('purva sync failed', { message: err.message });
    process.exitCode = 1;
  }
}

main();
