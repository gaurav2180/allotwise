"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowClockwiseIcon,
  HourglassMediumIcon,
  IdentificationCardIcon,
  LockSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { issueSteps } from "@/components/awaiting-allotment";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { IpoLogo } from "@/components/ipo-logo";
import { ResultChip } from "@/components/result-chip";
import { stateLine } from "@/components/ipo-row";
import { useAllotmentCheck } from "@/hooks/use-allotment-check";
import { useIpos } from "@/hooks/use-ipos";
import { usePans } from "@/hooks/use-pans";
import { useToday } from "@/hooks/use-today";
import { maskedBesideLabel, type PanEntry } from "@/lib/pan";
import type { IpoListItem } from "@/lib/schemas";
import { useApplications, useResults, type Application, type CheckResult } from "@/lib/tracking";
import { allotmentPublished, appIpoHref, capPrice, cn, inr } from "@/lib/utils";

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

/** The issue's four dates as a slim segmented track: done, under way, to come. */
function Journey({ ipo, today }: { ipo: IpoListItem; today: Date }) {
  const steps = issueSteps(ipo, today).map((s) => (ipo.listing ? { ...s, state: "done" as const } : s));
  return (
    <ol className="mt-3.5 grid grid-cols-4 gap-1.5" aria-label="Where this IPO stands">
      {steps.map((s) => (
        <li key={s.label} className="min-w-0">
          <span
            className="block h-1 rounded-pill"
            style={{
              background: s.state === "done" ? "var(--positive)" : s.state === "now" ? "var(--accent)" : "var(--chip-bg)",
              opacity: s.state === "done" ? 0.75 : 1,
            }}
            aria-hidden
          />
          <span className={cn("mt-1.5 block truncate text-[11px] font-medium", s.state === "next" && "text-dim")}>
            {s.label}
          </span>
          <span className="num block truncate text-[10px] text-dim">{s.when}</span>
        </li>
      ))}
    </ol>
  );
}

/** A soft pill for a PAN that has no result yet. */
function PendingChip({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-pill bg-chip px-2 py-0.5 text-[12px] font-medium whitespace-nowrap text-dim">
      <HourglassMediumIcon size={12} weight="fill" aria-hidden />
      {text}
    </span>
  );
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
  const [confirming, setConfirming] = useState(false);
  const panCount = Object.keys(app.pans).length;

  return (
    <li className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <IpoLogo name={app.name} src={ipo?.logo ?? null} />
        <div className="min-w-0 flex-1">
          <Link href={appIpoHref(app.slug)} className="block truncate text-[15px] font-semibold tracking-tight hover:underline">
            {app.name}
          </Link>
          <div className="mt-0.5 text-[12px] text-dim">{ipo ? stateLine(ipo, today) : "No longer in the IPO list"}</div>
        </div>
        {m && (
          <div className="shrink-0 text-right">
            <div
              className="num text-[16px] leading-tight font-semibold tracking-tight"
              style={m.kind === "gain" ? { color: tone(m.value) } : undefined}
            >
              {rupees(m.value)}
            </div>
            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-dim">
              {m.kind === "blocked" && <LockSimpleIcon size={11} weight="fill" aria-hidden />}
              {m.kind === "gain" ? "listing gain" : "blocked"}
            </div>
          </div>
        )}
      </div>

      {ipo && <Journey ipo={ipo} today={today} />}

      <ul className="mt-3.5 space-y-1.5">
        {Object.entries(app.pans).map(([id, p]) => {
          const pan = pans.find((x) => x.id === id);
          const r = results?.[id];
          const state = check.results[id];
          const extra = pan ? maskedBesideLabel(pan) : null;
          return (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-control px-3 py-2"
              style={{ background: "color-mix(in srgb, var(--chip-bg) 60%, transparent)" }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-pill text-dim"
                  style={{ background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--border)" }}
                  aria-hidden
                >
                  <IdentificationCardIcon size={14} />
                </span>
                <div className="min-w-0 leading-tight">
                  <div className={cn("truncate text-[13px] font-medium", !extra && pan && "num")}>
                    {pan?.label ?? "Removed PAN"}
                  </div>
                  <div className="num mt-0.5 text-[11px] text-dim">
                    {extra ? `${extra} · ` : ""}
                    {p.lots} lot{p.lots === 1 ? "" : "s"}
                    {ipo?.lotSize ? ` · ${inr(p.lots * ipo.lotSize)} shares` : ""}
                  </div>
                </div>
              </div>
              {state?.status === "checking" || state?.status === "queued" ? (
                <PendingChip text="Checking…" />
              ) : state?.status === "error" ? (
                <span className="text-[12px]" style={{ color: "var(--negative)" }}>
                  {state.message}
                </span>
              ) : r ? (
                <ResultChip result={r} lotSize={ipo?.lotSize ?? null} />
              ) : (
                <PendingChip text={registrarSlug ? "Not checked yet" : "Awaiting results"} />
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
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
          <Link href={appIpoHref(app.slug)} className="text-[12px] font-medium text-dim hover:text-text">
            View IPO &rarr;
          </Link>
        )}
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`Remove ${app.name} from My IPOs`}
          aria-haspopup="dialog"
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-[12px] text-dim hover:bg-row-hover hover:text-text"
        >
          <TrashIcon size={13} aria-hidden />
          Remove
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={`Remove ${app.name}?`}
          body={
            <>
              It comes off My IPOs on this device, with the {panCount} PAN{panCount === 1 ? "" : "s"} and lots you
              marked. You can mark it applied again from the IPO.
            </>
          }
          confirmLabel="Remove"
          onConfirm={() => {
            setConfirming(false);
            onRemove();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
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
  let blocked = 0;
  for (const app of apps) {
    const r = results[app.slug];
    if (Object.keys(app.pans).some((id) => r?.[id]?.sharesAllotted)) allottedIn++;
    const m = money(app, byslug.get(app.slug) ?? null, r);
    if (m?.kind === "blocked") blocked += m.value;
    if (m?.kind === "gain") {
      gain += m.value;
      gainKnown = true;
    }
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-3 divide-x divide-border overflow-hidden rounded-card border border-border bg-surface">
        {(
          [
            ["Applied", `${apps.length}`, blocked ? `${rupees(blocked)} blocked` : `IPO${apps.length === 1 ? "" : "s"}`],
            ["Allotted", `${allottedIn}`, `of ${apps.length}`],
            ["Gains", gainKnown ? rupees(gain) : "—", gainKnown ? "on allotted shares" : "after listing"],
          ] as const
        ).map(([label, value, sub], i) => (
          <div key={label} className="min-w-0 px-2.5 py-3 min-[400px]:px-3 sm:px-4">
            <div className="truncate text-[10px] font-medium tracking-wide text-dim uppercase min-[400px]:text-[11px]">{label}</div>
            <div
              className="num mt-1 text-[16px] leading-tight font-semibold tracking-tight min-[400px]:text-[20px] sm:text-[24px]"
              style={i === 2 && gainKnown ? { color: tone(gain) } : undefined}
            >
              {value}
            </div>
            <div className="num mt-0.5 text-[11px] leading-snug text-dim">{sub}</div>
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
