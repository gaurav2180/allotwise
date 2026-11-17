"use client";

import Link from "next/link";
import { ArrowClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import { IpoLogo } from "@/components/ipo-logo";
import { ResultChip } from "@/components/result-chip";
import { stateLine } from "@/components/ipo-row";
import { useAllotmentCheck } from "@/hooks/use-allotment-check";
import { useIpos } from "@/hooks/use-ipos";
import { usePans } from "@/hooks/use-pans";
import { useToday } from "@/hooks/use-today";
import { maskPan, type PanEntry } from "@/lib/pan";
import type { IpoListItem } from "@/lib/schemas";
import { useApplications, useResults, type Application, type CheckResult } from "@/lib/tracking";
import { allotmentPublished, appIpoHref, capPrice, inr } from "@/lib/utils";

const rupees = (n: number) => `${n < 0 ? "−" : ""}₹${inr(Math.abs(Math.round(n)))}`;
const tone = (n: number) => (n > 0 ? "var(--positive)" : n < 0 ? "var(--negative)" : undefined);

/** What one application comes to: money held now, or the listing gain on what was allotted. */
function money(app: Application, ipo: IpoListItem | null, results: Record<string, CheckResult> | undefined) {
  if (!ipo) return null;
  const price = ipo.listing?.issuePrice ?? capPrice(ipo.priceBand);
  if (ipo.listing) {
    const shares = Object.keys(app.pans).reduce((n, id) => n + (results?.[id]?.sharesAllotted ?? 0), 0);
    const known = Object.keys(app.pans).some((id) => results?.[id] && results[id].status !== "not_applied");
    return known ? { kind: "gain" as const, value: shares * (ipo.listing.price - ipo.listing.issuePrice), shares } : null;
  }
  if (!price || !ipo.lotSize || allotmentPublished(ipo)) return null;
  const lots = Object.values(app.pans).reduce((n, p) => n + p.lots, 0);
  return { kind: "blocked" as const, value: lots * ipo.lotSize * price };
}

function AppCard({
  app,
  ipo,
  pans,
  results,
  onRemove,
}: {
  app: Application;
  ipo: IpoListItem | null;
  pans: PanEntry[];
  results: Record<string, CheckResult> | undefined;
  onRemove: () => void;
}) {
  const today = useToday();
  const registrarSlug = ipo?.allotment.available ? ipo.allotment.ipo : undefined;
  const check = useAllotmentCheck(registrarSlug, ipo ? { slug: ipo.slug, name: ipo.name, lotSize: ipo.lotSize } : undefined);
  const appPans = Object.keys(app.pans)
    .map((id) => pans.find((p) => p.id === id))
    .filter((p): p is PanEntry => Boolean(p));
  const unchecked = appPans.filter((p) => !results?.[p.id]);
  const m = money(app, ipo, results);

  return (
    <li className="rounded-card border border-border bg-surface p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <IpoLogo name={app.name} src={ipo?.logo ?? null} />
        <div className="min-w-0 flex-1">
          <Link href={appIpoHref(app.slug)} className="block truncate text-[14px] font-medium hover:underline">
            {app.name}
          </Link>
          <div className="mt-0.5 text-[12px] text-dim">{ipo ? stateLine(ipo, today) : "No longer in the IPO list"}</div>
        </div>
        {m && (
          <div className="shrink-0 text-right">
            <div className="num text-[14px] font-medium" style={m.kind === "gain" ? { color: tone(m.value) } : undefined}>
              {m.kind === "gain" ? rupees(m.value) : rupees(m.value)}
            </div>
            <div className="text-[11px] text-dim">{m.kind === "gain" ? "listing gain" : "blocked"}</div>
          </div>
        )}
      </div>

      <ul className="mt-3 divide-y divide-border border-t border-border">
        {Object.entries(app.pans).map(([id, p]) => {
          const pan = pans.find((x) => x.id === id);
          const r = results?.[id];
          const state = check.results[id];
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 text-[13px]">
                <span className="font-medium">{pan?.label ?? "Removed PAN"}</span>
                {pan && <span className="num ml-1.5 text-[12px] text-dim">{maskPan(pan.pan)}</span>}
                <span className="num ml-1.5 text-[12px] text-dim">
                  · {p.lots} lot{p.lots === 1 ? "" : "s"}
                </span>
              </div>
              {state?.status === "checking" || state?.status === "queued" ? (
                <span className="text-[12px] text-dim">Checking…</span>
              ) : state?.status === "error" ? (
                <span className="text-[12px]" style={{ color: "var(--negative)" }}>
                  {state.message}
                </span>
              ) : r ? (
                <ResultChip result={r} lotSize={ipo?.lotSize ?? null} />
              ) : (
                <span className="text-[12px] text-dim">{registrarSlug ? "Not checked yet" : "Awaiting results"}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-2 flex items-center justify-between gap-2">
        {registrarSlug && appPans.length > 0 ? (
          <button
            type="button"
            onClick={() => check.run(unchecked.length ? unchecked : appPans)}
            disabled={check.isRunning}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border px-3 text-[12px] font-medium disabled:opacity-60"
            style={{ background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" }}
          >
            <ArrowClockwiseIcon size={13} weight="bold" className={check.isRunning ? "animate-spin" : ""} aria-hidden />
            {unchecked.length ? "Check results" : "Check again"}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${app.name} from My IPOs`}
          className="grid size-8 place-items-center rounded-control text-dim hover:bg-row-hover hover:text-text"
        >
          <TrashIcon size={14} />
        </button>
      </div>
    </li>
  );
}

/**
 * Every IPO the reader applied to, from application to listing: which PANs,
 * how many lots, the money held while results are awaited, each PAN's result,
 * and what the allotted shares made on listing day. All of it from this
 * device: what was marked "applied", and what checks found.
 */
export function MyIpos() {
  const { apps, remove } = useApplications();
  const results = useResults();
  const { pans, ready } = usePans();
  const ipos = useIpos();
  const list = ipos.data?.ipos ?? [];
  const byslug = new Map(list.map((i) => [i.slug, i]));

  if (!ready) return <div className="aw-skeleton h-40 rounded-card" />;

  if (!apps.length) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-center">
        <div className="text-[15px] font-medium">No applications yet</div>
        <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-dim">
          Open an IPO and tap <span className="font-medium text-text">Mark applied</span>, or check your PANs on an
          allotted IPO. Each application then shows up here, through to listing day.
        </p>
        <Link
          href="/app"
          className="mt-4 inline-flex h-9 items-center rounded-control border px-4 text-[13px] font-medium"
          style={{ background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" }}
        >
          Go to IPOs
        </Link>
      </div>
    );
  }

  // Awaited first (something still to come), then the rest, newest first.
  const sorted = [...apps].sort((a, b) => {
    const pa = byslug.get(a.slug), pb = byslug.get(b.slug);
    const wa = pa && !pa.listing ? 0 : 1, wb = pb && !pb.listing ? 0 : 1;
    return wa - wb || b.addedAt - a.addedAt;
  });

  let allottedIn = 0;
  let gain = 0;
  let gainKnown = false;
  for (const app of apps) {
    const r = results[app.slug];
    if (Object.keys(app.pans).some((id) => r?.[id]?.sharesAllotted)) allottedIn++;
    const m = money(app, byslug.get(app.slug) ?? null, r);
    if (m?.kind === "gain") {
      gain += m.value;
      gainKnown = true;
    }
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {[
          ["Applied", `${apps.length}`],
          ["Allotted", `${allottedIn}`],
          ["Listing gains", gainKnown ? rupees(gain) : "—"],
        ].map(([label, value], i) => (
          <div key={label} className="rounded-card border border-border bg-surface px-3 py-2.5">
            <div className="text-[11px] text-dim">{label}</div>
            <div className="num mt-0.5 text-[16px] font-semibold" style={i === 2 && gainKnown ? { color: tone(gain) } : undefined}>
              {value}
            </div>
          </div>
        ))}
      </div>
      <ul className="space-y-3">
        {sorted.map((app) => (
          <AppCard
            key={app.slug}
            app={app}
            ipo={byslug.get(app.slug) ?? null}
            pans={pans}
            results={results[app.slug]}
            onRemove={() => remove(app.slug)}
          />
        ))}
      </ul>
      <p className="mt-4 text-[11px] leading-relaxed text-dim">
        Kept on this device only, like your saved PANs. Listing gain is allotted shares × (listing price − issue
        price), before any later move in the share price.
      </p>
    </div>
  );
}
