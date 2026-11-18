"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { IpoLogo } from "@/components/ipo-logo";
import { ResultChip } from "@/components/result-chip";
import { checkOne } from "@/hooks/use-allotment-check";
import { useIpos } from "@/hooks/use-ipos";
import { usePans } from "@/hooks/use-pans";
import { useToday } from "@/hooks/use-today";
import { maskedBesideLabel } from "@/lib/pan";
import { ApiError, type IpoListItem } from "@/lib/schemas";
import { recordCheck, useResults } from "@/lib/tracking";
import { daysUntil, formatDate } from "@/lib/utils";

/** How far back "recent results" reaches: today and the three days before it. */
const RECENT_DAYS = 3;
/** The backend allows this many checks per visitor per 15 minutes. */
const CHECKS_PER_WINDOW = 20;

/** IPOs checkable in the app whose results came out in the last few days, newest first. */
export function recentResults(ipos: IpoListItem[], today: Date): IpoListItem[] {
  return ipos
    .filter((i) => {
      if (!i.allotment.available || !i.allotmentDate) return false;
      const d = daysUntil(i.allotmentDate, today);
      return d !== null && d <= 0 && d >= -RECENT_DAYS;
    })
    .sort((a, b) => (b.allotmentDate ?? "").localeCompare(a.allotmentDate ?? ""));
}

type PairState = { status: "queued" | "checking" } | { status: "error"; message: string };

/**
 * Every saved PAN against every IPO whose results came out recently, in one
 * go, instead of opening each IPO. Checks run one after another (the backend
 * allows 20 per 15 minutes per visitor), stop cleanly at that limit, and each
 * result is kept, so it shows here and in My IPOs next time.
 */
export function TodaysResults() {
  const { pans, ready } = usePans();
  const ipos = useIpos();
  const today = useToday();
  const results = useResults();
  const recent = recentResults(ipos.data?.ipos ?? [], today);
  const [states, setStates] = useState<Record<string, PairState>>({});
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState<string | null>(null);
  const cancel = useRef(false);

  if (!ready || ipos.isPending) return <div className="aw-skeleton h-40 rounded-card" />;

  if (!pans.length) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-center text-[13px] text-dim">
        Save your PANs first, then check them all here in one go.
        <div className="mt-4">
          <Link
            href="/pans"
            className="inline-flex h-9 items-center rounded-control border px-4 text-[13px] font-medium"
            style={{ background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" }}
          >
            Add a PAN
          </Link>
        </div>
      </div>
    );
  }

  if (!recent.length) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-center">
        <div className="text-[15px] font-medium">No results out in the last few days</div>
        <p className="mt-1.5 text-[13px] text-dim">
          When an IPO&rsquo;s allotment comes out, it shows up here to check with all your PANs at once.
        </p>
      </div>
    );
  }

  const key = (slug: string, panId: string) => `${slug}|${panId}`;
  const pairs = recent.flatMap((ipo) => pans.map((pan) => ({ ipo, pan })));

  const runAll = async () => {
    setRunning(true);
    setStopped(null);
    cancel.current = false;
    // Unchecked first, so a limit reached partway still leaves the most new results.
    const order = [...pairs].sort(
      (a, b) => Number(Boolean(results[a.ipo.slug]?.[a.pan.id])) - Number(Boolean(results[b.ipo.slug]?.[b.pan.id]))
    );
    setStates(Object.fromEntries(order.map((p) => [key(p.ipo.slug, p.pan.id), { status: "queued" } as PairState])));
    for (const [i, { ipo, pan }] of order.entries()) {
      const k = key(ipo.slug, pan.id);
      setStates((s) => ({ ...s, [k]: { status: "checking" } }));
      try {
        const data = await checkOne(ipo.allotment.ipo!, pan.pan);
        recordCheck({ slug: ipo.slug, name: ipo.name, lotSize: ipo.lotSize }, pan.id, data);
        setStates((s) => {
          const next = { ...s };
          delete next[k];
          return next;
        });
      } catch (err) {
        const e = err instanceof ApiError ? err : new ApiError("INTERNAL", "The check failed.");
        setStates((s) => ({ ...s, [k]: { status: "error", message: e.message } }));
        if (e.code === "RATE_LIMITED" || e.code === "DISTINCT_PAN_LIMIT") {
          setStopped("The registrars’ limit was reached. Check the rest again in about 15 minutes.");
          setStates((s) => {
            const next = { ...s };
            for (const rest of order.slice(i + 1)) delete next[key(rest.ipo.slug, rest.pan.id)];
            return next;
          });
          break;
        }
      }
    }
    setRunning(false);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-3">
        <p className="text-[13px]">
          <span className="font-medium">
            {recent.length} IPO{recent.length === 1 ? "" : "s"} × {pans.length} PAN{pans.length === 1 ? "" : "s"}
          </span>{" "}
          <span className="text-dim">
            = {pairs.length} check{pairs.length === 1 ? "" : "s"}
          </span>
        </p>
        <button
          type="button"
          onClick={runAll}
          disabled={running}
          className="inline-flex h-9 items-center gap-1.5 rounded-control border px-4 text-[13px] font-medium disabled:opacity-60"
          style={{ background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" }}
        >
          <ArrowClockwiseIcon size={14} weight="bold" className={running ? "animate-spin" : ""} aria-hidden />
          {running ? "Checking…" : "Check all"}
        </button>
        {pairs.length > CHECKS_PER_WINDOW && (
          <p className="w-full text-[12px] text-dim">
            The registrars allow {CHECKS_PER_WINDOW} checks per 15 minutes, so the last {pairs.length - CHECKS_PER_WINDOW}{" "}
            may need a second go.
          </p>
        )}
      </div>

      {stopped && (
        <p role="status" className="mb-3 rounded-control bg-chip px-3 py-2 text-[12px] text-dim">
          {stopped}
        </p>
      )}

      <ul className="space-y-3">
        {recent.map((ipo) => (
          <li key={ipo.slug} className="rounded-card border border-border bg-surface p-3 sm:p-4">
            <div className="flex items-center gap-3">
              <IpoLogo name={ipo.name} src={ipo.logo} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium">{ipo.name}</div>
                <div className="text-[12px] text-dim">Results out {formatDate(ipo.allotmentDate)}</div>
              </div>
            </div>
            <ul className="mt-3 divide-y divide-border border-t border-border">
              {pans.map((pan) => {
                const st = states[key(ipo.slug, pan.id)];
                const r = results[ipo.slug]?.[pan.id];
                return (
                  <li key={pan.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-[13px]">
                      <span className="font-medium">{pan.label}</span>
                      {maskedBesideLabel(pan) && <span className="num ml-1.5 text-[12px] text-dim">{maskedBesideLabel(pan)}</span>}
                    </span>
                    {st?.status === "checking" ? (
                      <span className="text-[12px] text-dim">Checking…</span>
                    ) : st?.status === "queued" ? (
                      <span className="text-[12px] text-dim">Waiting…</span>
                    ) : st?.status === "error" ? (
                      <span className="text-[12px]" style={{ color: "var(--negative)" }}>
                        {st.message}
                      </span>
                    ) : r ? (
                      <ResultChip result={r} lotSize={ipo.lotSize} />
                    ) : (
                      <span className="text-[12px] text-dim">Not checked yet</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
