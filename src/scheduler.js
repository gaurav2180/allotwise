import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { logger } from './lib/logger.js';

// Dependency-free periodic scheduler. Each job runs a sync script in its own
// child process so a crash in one never takes down the server, and the DB is
// touched by a short-lived writer rather than the long-lived web process.
//
// Jobs are staggered and guarded against overlap (a slow run skips its next
// tick rather than piling up). Intervals are configurable; the defaults suit a
// tracker where GMP/subscription move within the day and registrar mappings
// change slowly.

const here = dirname(fileURLToPath(import.meta.url));
const scriptsDir = resolve(here, '..', 'scripts');

const running = new Set();

function runScript(name, file) {
  if (running.has(name)) {
    logger.warn('scheduler skip: still running', { job: name });
    return;
  }
  running.add(name);
  const started = Date.now();
  const child = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', resolve(scriptsDir, file)], {
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  child.on('exit', (code) => {
    running.delete(name);
    logger.info('scheduler job done', { job: name, code, ms: Date.now() - started });
  });
  child.on('error', (err) => {
    running.delete(name);
    logger.error('scheduler job error', { job: name, message: err.message });
  });
}

// Registrar sync + GMP + metadata + linking, in order, as one chain so links
// are rebuilt only after their inputs are fresh. Sequential via a tiny runner.
function runChain(name, files) {
  if (running.has(name)) {
    logger.warn('scheduler skip: still running', { job: name });
    return;
  }
  running.add(name);
  const started = Date.now();
  let i = 0;
  const next = () => {
    if (i >= files.length) {
      running.delete(name);
      logger.info('scheduler chain done', { job: name, ms: Date.now() - started });
      return;
    }
    const file = files[i++];
    const child = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', resolve(scriptsDir, file)], {
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    child.on('exit', next);
    child.on('error', (err) => {
      logger.error('scheduler chain step error', { job: name, file, message: err.message });
      next();
    });
  };
  next();
}

/**
 * Evening fast refresh (src/lib/fastRefresh.js): re-read only the lists of
 * registrars with an issue due and not yet checkable. Skipped while the full
 * list refresh is running, which reads them all anyway.
 */
async function fastRefresh() {
  if (running.has('registrar-lists') || running.has('registrars')) return;
  try {
    const { planFastRefresh } = await import('./lib/fastRefresh.js');
    const { listMarketIpos, registrarSlugForMarket } = await import('./db/index.js');
    const { mergeBySlug } = await import('./gmp/index.js');
    const { due, modules } = planFastRefresh(mergeBySlug(listMarketIpos()), (slug) => Boolean(registrarSlugForMarket(slug)));
    if (!modules.length) return;
    logger.info('fast registrar refresh', { due, modules });
    runChain('registrar-lists-fast', [...modules.map((m) => `sync-${m}.js`), 'link-ipos.js', 'notify-allotment.js']);
  } catch (err) {
    logger.error('fast registrar refresh failed', { message: err.message });
  }
}

export function startScheduler() {
  const { registrarsMs, gmpMetaMs, registrarListsMs, registrarCheckMs, fastListsMs, runOnStart } = config.scheduler;

  const jobs = [
    {
      name: 'registrars',
      every: registrarsMs,
      // Registrar mappings + GMP + metadata + identity links.
      run: () =>
        runChain('registrars', [
          'sync-kfintech.js',
          'sync-linkintime.js',
          'sync-bigshare.js',
          'sync-maashitla.js',
          'sync-skyline.js',
          'sync-purva.js',
          'sync-gmp.js',
          'sync-metadata.js',
          'link-ipos.js',
          'notify-allotment.js',
        ]),
    },
    // GMP alone, more often than the full chain, so premiums stay fresh.
    { name: 'gmp', every: gmpMetaMs, run: () => runScript('gmp', 'sync-gmp.js') },
    // The registrars' company lists on their own, much more often than hourly:
    // a registrar publishes an issue the moment its allotment is final, and
    // until the next sync after that the issue has no in-app check.
    {
      name: 'registrar-lists',
      every: registrarListsMs,
      run: () =>
        runChain('registrar-lists', [
          'sync-kfintech.js',
          'sync-linkintime.js',
          'sync-bigshare.js',
          'sync-maashitla.js',
          'sync-skyline.js',
          'sync-purva.js',
          'link-ipos.js',
          // Right after the links, so a newly published issue is notified now.
          'notify-allotment.js',
        ]),
    },
    // Self-test of every registrar and the coverage report, so a source that
    // breaks is found by the schedule rather than by a missing button.
    { name: 'registrar-check', every: registrarCheckMs, run: () => runScript('registrar-check', 'check-registrars.js') },
    // Every 2 min in the evening while an issue is due and not yet checkable.
    { name: 'registrar-lists-fast', every: fastListsMs, run: fastRefresh },
  ];

  const timers = [];
  jobs.forEach((job, idx) => {
    // Stagger initial kicks so they do not all fire at once.
    if (runOnStart) setTimeout(job.run, 4000 * (idx + 1));
    timers.push(setInterval(job.run, job.every));
  });

  logger.info('scheduler started', {
    registrarsMin: Math.round(registrarsMs / 60000),
    gmpMin: Math.round(gmpMetaMs / 60000),
    registrarListsMin: Math.round(registrarListsMs / 60000),
    registrarCheckMin: Math.round(registrarCheckMs / 60000),
    fastListsMin: Math.round(fastListsMs / 60000),
    runOnStart,
  });

  return () => timers.forEach(clearInterval);
}
