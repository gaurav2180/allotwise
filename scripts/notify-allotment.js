#!/usr/bin/env node
// Sends "allotment is out" web push notifications to browsers that asked for
// them (src/routes/push.js). Runs after the registrar lists are refreshed,
// every 15 min, so a notification goes out within minutes of the registrar
// publishing. When to send is decided in src/lib/allotmentNotify.js.

import webpush from 'web-push';
import { config } from '../src/config.js';
import {
  listPushSubscriptions,
  deletePushSubscription,
  setPushSlugs,
  pushWasSent,
  markPushSent,
  getMarketIpoBySlug,
  registrarSlugForMarket,
} from '../src/db/index.js';
import { mergeBySlug } from '../src/gmp/index.js';
import { registrarModuleFor } from '../src/lib/coverage.js';
import { decide } from '../src/lib/allotmentNotify.js';
import { logger } from '../src/lib/logger.js';

const KIND = 'allotment';

async function main() {
  const { publicKey, privateKey, subject } = config.push;
  if (!publicKey || !privateKey) return; // push not configured: nothing to do
  webpush.setVapidDetails(subject, publicKey, privateKey);

  const subs = listPushSubscriptions();
  const ipos = new Map();
  const lookup = (slug) => {
    if (!ipos.has(slug)) {
      const [ipo] = mergeBySlug(getMarketIpoBySlug(slug));
      ipos.set(slug, ipo ?? null);
    }
    return ipos.get(slug);
  };

  let sent = 0;
  let gone = 0;
  let failed = 0;
  for (const sub of subs) {
    const keep = [];
    let dead = false;
    for (const slug of sub.slugs) {
      if (dead) break;
      const ipo = lookup(slug);
      const verdict = decide({
        ipo,
        linked: Boolean(ipo && registrarSlugForMarket(slug)),
        inApp: Boolean(ipo && registrarModuleFor(ipo.registrarName)),
      });
      if (verdict.action === 'drop') continue;
      if (verdict.action === 'wait') {
        keep.push(slug);
        continue;
      }
      if (pushWasSent(sub.endpoint, slug, KIND)) continue;
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify({ title: verdict.title, body: verdict.body, url: `/app?ipo=${encodeURIComponent(slug)}`, tag: `allotment-${slug}` }),
          { TTL: 12 * 60 * 60, urgency: 'high' }
        );
        markPushSent(sub.endpoint, slug, KIND);
        sent++;
      } catch (err) {
        // 404/410: the browser dropped this subscription (site data cleared,
        // permission revoked). Anything else is tried again next run.
        if (err.statusCode === 404 || err.statusCode === 410) {
          dead = true;
        } else {
          failed++;
          keep.push(slug);
          logger.warn('push send failed', { status: err.statusCode ?? null, message: err.message });
        }
      }
    }
    if (dead || keep.length === 0) {
      deletePushSubscription(sub.endpoint);
      if (dead) gone++;
    } else if (keep.length !== sub.slugs.length) {
      setPushSlugs(sub.endpoint, keep);
    }
  }
  logger.info('allotment notifications', { subscriptions: subs.length, sent, gone, failed });
}

main().catch((err) => {
  logger.error('allotment notifications failed', { message: err.message });
  process.exitCode = 1;
});
