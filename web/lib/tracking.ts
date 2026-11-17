"use client";

import { useCallback, useMemo } from "react";
import { z } from "zod";
import { readLocal, useLocalStore, writeLocal } from "@/hooks/use-local-store";
import { loadPans } from "@/lib/pan";
import type { AllotmentResponse } from "@/lib/schemas";

/*
 * What a reader keeps track of, on this device only, like their saved PANs:
 * the IPOs they watch, the ones they applied to, and the last result of each
 * check. Applications are keyed by the saved PAN's id, never the PAN itself,
 * so these stores hold no PAN at all.
 */

// ------------------------------------------------------------------ watchlist

const WATCH_KEY = "aw:watchlist:v1";
const watchSchema = z.array(z.string());
const NO_SLUGS: string[] = [];

/** IPOs starred to keep at the top of their tab. */
export function useWatchlist() {
  const [slugs, update] = useLocalStore(WATCH_KEY, watchSchema, NO_SLUGS);
  const watched = useMemo(() => new Set(slugs), [slugs]);
  const toggle = useCallback(
    (slug: string) => update((cur) => (cur.includes(slug) ? cur.filter((s) => s !== slug) : [...cur, slug])),
    [update]
  );
  return { watched, toggle };
}

// --------------------------------------------------------------- applications

const APPS_KEY = "aw:applications:v1";
const appSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** Per saved PAN id: lots applied for, and whether a check confirmed it. */
  pans: z.record(z.string(), z.object({ lots: z.number().int().min(1).max(999), confirmed: z.boolean() })),
  addedAt: z.number(),
});
const appsSchema = z.array(appSchema);
export type Application = z.infer<typeof appSchema>;
const NO_APPS: Application[] = [];

export function useApplications() {
  const [apps, update] = useLocalStore(APPS_KEY, appsSchema, NO_APPS);

  /** Mark (or change) which saved PANs applied to an IPO, and for how many lots. */
  const mark = useCallback(
    (slug: string, name: string, panIds: string[], lots: number) =>
      update((cur) => {
        const prev = cur.find((a) => a.slug === slug);
        const pans: Application["pans"] = {};
        for (const id of panIds) pans[id] = prev?.pans[id]?.confirmed ? prev.pans[id] : { lots, confirmed: false };
        const rest = cur.filter((a) => a.slug !== slug);
        return panIds.length ? [...rest, { slug, name, pans, addedAt: prev?.addedAt ?? Date.now() }] : rest;
      }),
    [update]
  );
  const remove = useCallback((slug: string) => update((cur) => cur.filter((a) => a.slug !== slug)), [update]);
  return { apps, mark, remove };
}

// -------------------------------------------------------------------- results

const RESULTS_KEY = "aw:results:v1";
const resultSchema = z.object({
  status: z.enum(["allotted", "partially_allotted", "not_allotted", "not_applied"]),
  sharesApplied: z.number(),
  sharesAllotted: z.number(),
  checkedAt: z.number(),
});
const resultsSchema = z.record(z.string(), z.record(z.string(), resultSchema));
export type CheckResult = z.infer<typeof resultSchema>;
const NO_RESULTS: Record<string, Record<string, CheckResult>> = {};

/** The last check result per IPO (market slug) and saved PAN id. */
export function useResults() {
  return useLocalStore(RESULTS_KEY, resultsSchema, NO_RESULTS)[0];
}

/**
 * Remember what a check found, for a saved PAN. A check that finds an
 * application also records it, with the lots the registrar shows, so My IPOs
 * fills itself in from checks alone. A PAN that is not saved (a one-off check
 * typed into a card) is not remembered at all.
 */
export function recordCheck(
  ipo: { slug: string; name: string; lotSize: number | null },
  panId: string,
  response: AllotmentResponse
) {
  if (response.kind !== "result") return;
  if (!loadPans().some((p) => p.id === panId)) return;

  const s = response.summary;
  const result: CheckResult = response.found && s
    ? { status: s.status, sharesApplied: s.totalSharesApplied, sharesAllotted: s.totalSharesAllotted, checkedAt: Date.now() }
    : { status: "not_applied", sharesApplied: 0, sharesAllotted: 0, checkedAt: Date.now() };

  const results = readLocal(RESULTS_KEY, resultsSchema, NO_RESULTS);
  writeLocal(RESULTS_KEY, { ...results, [ipo.slug]: { ...results[ipo.slug], [panId]: result } });

  if (result.status === "not_applied") return;
  const lots = ipo.lotSize ? Math.max(1, Math.round(result.sharesApplied / ipo.lotSize)) : 1;
  const apps = readLocal(APPS_KEY, appsSchema, NO_APPS);
  const prev = apps.find((a) => a.slug === ipo.slug);
  const next: Application = {
    slug: ipo.slug,
    name: ipo.name,
    pans: { ...prev?.pans, [panId]: { lots, confirmed: true } },
    addedAt: prev?.addedAt ?? Date.now(),
  };
  writeLocal(APPS_KEY, [...apps.filter((a) => a.slug !== ipo.slug), next]);
}
