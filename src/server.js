import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { startScheduler } from './scheduler.js';
import { logger } from './lib/logger.js';

getDb();

// Bind `::` explicitly rather than leaving the host to Node's default. Railway's
// private network is IPv6-only, so a service reachable at
// `<name>.railway.internal` must be listening on the IPv6 wildcard; `::` is
// dual-stack here (Node does not set IPV6_V6ONLY), so public IPv4 traffic still
// arrives. Relying on the default works only while IPv6 happens to be available
// at startup, which is exactly the thing that fails silently.
//
// Where the machine has no IPv6 at all (some containers and CI runners),
// binding `::` fails with EAFNOSUPPORT before anything listens; there the
// server falls back to IPv4's wildcard instead of crashing.
const app = createApp();
const listening = (host) => () =>
  logger.info('allotwise listening', { port: config.port, host, env: process.env.NODE_ENV ?? 'development' });

let server = app.listen(config.port, '::', listening('::'));
server.on('error', (err) => {
  if (err.code !== 'EAFNOSUPPORT' && err.code !== 'EADDRNOTAVAIL') throw err;
  logger.warn('no IPv6 here, listening on IPv4 only', { code: err.code });
  server = app.listen(config.port, '0.0.0.0', listening('0.0.0.0'));
});

// Opt-in in-process scheduler. Off by default -- prefer `npm run scheduler` as a
// separate process in production.
const stopScheduler = config.scheduler.enabled ? startScheduler() : null;

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    logger.info('shutting down', { signal: sig });
    stopScheduler?.();
    server.close(() => process.exit(0));
  });
}
