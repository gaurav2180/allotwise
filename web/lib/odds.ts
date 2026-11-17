/**
 * The chance of getting one lot, from how many times a category is subscribed.
 *
 * Retail (and the minimum sHNI and bHNI applications) are allotted by lottery
 * when oversubscribed: SEBI's rule is one minimum lot each to as many
 * applicants as the shares allow, drawn at random. Subscription is measured in
 * shares, so if every applicant asked for one lot, N times subscribed would mean
 * one lot for one applicant in N. Applicants who ask for more lots make the
 * pool of applications smaller, so the true chance is that or a little better:
 * "about 1 in N" is the honest, slightly cautious reading.
 *
 * At or below 1x, everyone who applied gets at least a lot.
 */
export type Chance = { kind: "all" } | { kind: "one-in"; n: number };

export function chanceFromTimes(times: number | null | undefined): Chance | null {
  if (times === null || times === undefined || !Number.isFinite(times) || times <= 0) return null;
  if (times <= 1) return { kind: "all" };
  return { kind: "one-in", n: Math.max(2, Math.round(times)) };
}

export function describeChance(c: Chance): string {
  return c.kind === "all" ? "Every application" : `About 1 in ${c.n.toLocaleString("en-IN")}`;
}
