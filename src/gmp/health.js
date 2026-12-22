// What a GMP sync's result says about the source, as alert incidents
// (src/lib/alerts.js reportIncidents: sent when they appear, again as resolved
// when they clear).
//
// Buzz now comes from a figure InvestorGain sends with its table but no longer
// shows (~gmp_percent_calc, see investorgain.js). If it drops that too, the sync
// still succeeds and every issue quietly shows no Buzz. This catches that: a
// table that parsed fine, with issues that should be quoted, and none quoted.

const QUOTABLE = new Set(['open', 'upcoming', 'closed']);
const MIN_QUOTABLE = 2;

/** Map of incident key to message for one sync's records and source results. */
export function buzzIncidents(records, sources) {
  const incidents = new Map();
  if (!sources.length || !sources.every((s) => s.ok)) return incidents; // fetch failures alert on their own
  const quotable = records.filter((r) => QUOTABLE.has(r.status) && r.listingPrice === null && r.priceBand);
  const quoted = quotable.filter((r) => r.gmp !== null);
  if (quotable.length >= MIN_QUOTABLE && quoted.length === 0) {
    incidents.set(
      'buzz:blank',
      `Buzz is blank: InvestorGain's table parsed (${records.length} issues, ${quotable.length} priced and unlisted) but none has a premium. ` +
        'Its hidden ~gmp_percent_calc field has probably gone; see src/gmp/investorgain.js hiddenGmpPercents.'
    );
  }
  return incidents;
}
