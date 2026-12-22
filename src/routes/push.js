import express, { Router } from 'express';
import { config } from '../config.js';
import { badRequest } from '../lib/errors.js';
import { parseSlug } from '../lib/validate.js';
import { parseSubscription } from '../lib/allotmentNotify.js';
import { savePushSubscription, deletePushSubscription } from '../db/index.js';

// "Tell me when allotment is out", by web push. The web app sends its browser
// subscription and the slugs of the issues it follows; scripts/
// notify-allotment.js sends the notifications. Nothing here identifies a
// person: a push endpoint, its keys and a list of IPO slugs.

export const pushRouter = Router();

const pushEnabled = () => Boolean(config.push.publicKey && config.push.privateKey);
const readBody = express.json({ limit: '4kb' });

pushRouter.get('/push/key', (req, res) => {
  res.json({ enabled: pushEnabled(), publicKey: pushEnabled() ? config.push.publicKey : null });
});

/** Replace the issues one browser follows. An empty list unsubscribes it. */
pushRouter.post('/push/subscribe', readBody, (req, res, next) => {
  try {
    if (!pushEnabled()) throw badRequest('PUSH_DISABLED', 'Notifications are not set up on this server.');
    const sub = parseSubscription(req.body?.subscription);
    if (!sub) throw badRequest('SUBSCRIPTION_INVALID', 'Not a browser push subscription.');
    const raw = req.body?.slugs;
    if (!Array.isArray(raw)) throw badRequest('SLUGS_INVALID', 'slugs must be a list.');
    const slugs = [...new Set(raw.map((s) => parseSlug(s)))];
    if (slugs.length > config.push.maxSlugs) {
      throw badRequest('SLUGS_TOO_MANY', `Follow at most ${config.push.maxSlugs} IPOs at once.`);
    }
    if (slugs.length === 0) deletePushSubscription(sub.endpoint);
    else savePushSubscription({ ...sub, slugs });
    res.set('cache-control', 'no-store').json({ ok: true, slugs });
  } catch (err) {
    next(err);
  }
});

pushRouter.post('/push/unsubscribe', readBody, (req, res, next) => {
  try {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length > 1024) throw badRequest('ENDPOINT_INVALID', 'Send the endpoint.');
    deletePushSubscription(endpoint);
    res.set('cache-control', 'no-store').json({ ok: true });
  } catch (err) {
    next(err);
  }
});
