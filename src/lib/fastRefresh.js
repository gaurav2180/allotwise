// The evening fast refresh: which registrar lists to re-read every couple of
// minutes, and whether to at all.
//
// Registrars publish allotment in the evening (MUFG put up Anjali Labtech at
// about 10:30 pm IST on 23 Dec 2026), and the regular list refresh runs every
// 15 minutes, so the in-app check could trail the registrar by up to that.
// In the evening window, while an issue is due and not yet checkable, only
// that issue's registrar list is re-read every SCHEDULER_FAST_LISTS_MS
// (2 min); with no such issue, nothing runs. The registrars see one extra
// request per refresh, for a few evenings a week.

import { registrarModuleFor } from './coverage.js';

export const WINDOW_START_HOUR_IST = 17; // 5 pm
export const WINDOW_END_HOUR_IST = 1; // up to 1 am, exclusive
/** Days after its allotment date an issue still counts as due. */
export const DUE_FOR_DAYS = 3;
export const ALL_MODULES = ['kfintech', 'linkintime', 'bigshare', 'maashitla', 'skyline', 'purva'];

const IST_MS = 5.5 * 60 * 60 * 1000;

function ist(now) {
  const t = new Date(now.getTime() + IST_MS);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function inWindow(now = new Date()) {
  const { hour } = ist(now);
  return hour >= WINDOW_START_HOUR_IST || hour < WINDOW_END_HOUR_IST;
}

/**
 * ipos: market rows ({ slug, status, allotmentDate, listingPrice, registrarName })
 * linked: slug -> whether a registrar already lists it
 * Returns { due: slugs, modules: registrar modules to re-read }.
 */
export function planFastRefresh(ipos, linked, now = new Date()) {
  if (!inWindow(now)) return { due: [], modules: [] };
  const { date, hour } = ist(now);
  // After midnight it is still the evening of the day before.
  const evening = hour < WINDOW_END_HOUR_IST ? addDays(date, -1) : date;
  // Due today, the last few days, or tomorrow: registrars sometimes publish
  // the evening before the stated date.
  const from = addDays(evening, -DUE_FOR_DAYS);
  const to = addDays(evening, 1);

  const due = ipos.filter(
    (i) =>
      i.allotmentDate &&
      i.allotmentDate >= from &&
      i.allotmentDate <= to &&
      i.status !== 'listed' &&
      (i.listingPrice === null || i.listingPrice === undefined) &&
      !linked(i.slug)
  );
  const modules = new Set();
  for (const i of due) {
    const m = registrarModuleFor(i.registrarName);
    if (m) modules.add(m);
    // Registrar not known yet (newer issues get it only once allotment is
    // out): every list, since any of them may be the one.
    else if (!i.registrarName) ALL_MODULES.forEach((x) => modules.add(x));
    // A known registrar we cannot query: nothing to re-read.
  }
  return { due: due.map((i) => i.slug), modules: ALL_MODULES.filter((m) => modules.has(m)) };
}
