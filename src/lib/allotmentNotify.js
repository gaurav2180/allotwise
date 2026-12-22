// Which "allotment is out" notifications are due, decided without sending
// anything, so the rule is testable. scripts/notify-allotment.js sends them.
//
// The rule mirrors the web app's allotmentPublished (web/lib/utils.ts):
//   - an issue at a registrar Allotwise queries itself: when that registrar
//     actually lists it (the issue has an ipo_links row), so the person can
//     check their PANs the moment they tap the notification;
//   - an issue whose registrar we can only link to: from 8 pm IST on its
//     allotment date, when registrars have usually published, saying to
//     check on the registrar's site.
// An issue that has listed, or whose allotment date is more than
// STALE_AFTER_DAYS behind, is dropped without a notification: telling someone
// days late is noise, not help.

export const LINK_OUT_HOUR_IST = 20;
export const STALE_AFTER_DAYS = 4;

const IST_MS = 5.5 * 60 * 60 * 1000;

function istNow(now) {
  const t = new Date(now.getTime() + IST_MS);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * For one followed issue: 'send' with the message, 'drop' (finished, nothing
 * to say), or 'wait'.
 *   ipo: { name, allotmentDate, listingPrice, status, registrarName } or null
 *   linked: whether the registrar we query already lists it
 *   inApp: whether we query this issue's registrar at all
 */
export function decide({ ipo, linked, inApp }, now = new Date()) {
  if (!ipo) return { action: 'drop' };
  const { date, hour } = istNow(now);
  if (ipo.listingPrice !== null && ipo.listingPrice !== undefined) return { action: 'drop' };
  if (ipo.status === 'listed') return { action: 'drop' };
  if (ipo.allotmentDate && daysBetween(ipo.allotmentDate, date) > STALE_AFTER_DAYS) return { action: 'drop' };

  if (linked) {
    return {
      action: 'send',
      title: `${ipo.name}: allotment is out`,
      body: 'Tap to check all your saved PANs at once.',
    };
  }
  if (!inApp && ipo.allotmentDate) {
    const due = ipo.allotmentDate < date || (ipo.allotmentDate === date && hour >= LINK_OUT_HOUR_IST);
    if (due) {
      return {
        action: 'send',
        title: `${ipo.name}: allotment should be out`,
        body: `Check it on ${ipo.registrarName ? `${shortRegistrar(ipo.registrarName)}'s` : "the registrar's"} site. Tap for the link.`,
      };
    }
  }
  return { action: 'wait' };
}

/** "Bigshare Services Pvt.Ltd." -> "Bigshare Services". */
export function shortRegistrar(name) {
  return String(name)
    .replace(/\s*\(India\)/i, '')
    .replace(/\s*(Pvt\.?\s*Ltd\.?|Private Limited|Limited|Ltd\.?)\s*$/i, '')
    .trim();
}

/** Push endpoints we deliver to: the browsers' own push services, nothing else. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** A subscription as the browser sends it, checked; null if it is not one. */
export function parseSubscription(sub) {
  if (!sub || typeof sub !== 'object') return null;
  const { endpoint, keys } = sub;
  if (typeof endpoint !== 'string' || endpoint.length > 1024) return null;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some((re) => re.test(url.hostname))) return null;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  if (p256dh.length > 200 || auth.length > 100 || !B64URL.test(p256dh) || !B64URL.test(auth)) return null;
  return { endpoint, p256dh, auth };
}
