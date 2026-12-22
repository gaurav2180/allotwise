"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  CaretDownIcon,
  SealCheckIcon,
  StarIcon,
  CurrencyInrIcon,
  TagIcon,
  TrendUpIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { PanResult } from "@/components/pan-result";
import { QuickCheck } from "@/components/quick-check";
import { AwaitingAllotment } from "@/components/awaiting-allotment";
import { ApplyMarker } from "@/components/apply-marker";
import { IpoLogo } from "@/components/ipo-logo";
import { IpoDetailPanel } from "@/components/ipo-detail";
import { AllotmentAlert } from "@/components/allotment-alert";
import { useAllotmentCheck } from "@/hooks/use-allotment-check";
import { useWatchlist } from "@/lib/tracking";
import { useAccordionHeight } from "@/hooks/use-accordion-height";
import { useToday } from "@/hooks/use-today";
import type { IpoListItem } from "@/lib/schemas";
import type { PanEntry } from "@/lib/pan";
import {
  allotmentOut,
  allotmentOverdue,
  allotmentPublished,
  cn,
  derivePhase,
  expectedGain,
  formatDate,
  formatPriceBand,
  inr,
  pctRange,
  relativeDay,
  signedPct,
  times,
  wholePct,
  boardLabel,
} from "@/lib/utils";

/**
 * Plain-language state, not the raw status enum. This line is what decides the
 * next click, so it says what can be done rather than what the record says.
 * Within a week a countdown reads faster than a date.
 */
export function stateLine(ipo: IpoListItem, now = new Date()): string {
  // A listed issue has an outcome, which outranks anything still pending. The
  // price it listed at has its own cell; this line says when.
  if (ipo.listing || ipo.listedOn) {
    const on = ipo.listedOn ?? ipo.listingDate;
    if (!on) return "Listed";
    return relativeDay(on, now) === "today" ? "Listed today" : `Listed ${formatDate(on)}`;
  }
  if (allotmentPublished(ipo, now)) return "Allotment out";
  // The date has come but the registrar has not published yet: it sits in
  // Awaiting, and the line says why.
  if (allotmentOverdue(ipo, now)) return "Awaiting registrar results";
  if (allotmentOut(ipo, now)) return "Allotment due today";

  // Derived from dates, not the scraped status, which goes stale overnight.
  // "Today" carries no date alongside it — it would just repeat the date the
  // reader is already looking at it on. Anything else pairs the relative word
  // with the actual date, since "in 2d" alone means checking a calendar.
  switch (derivePhase(ipo, now)) {
    case "open": {
      const rel = relativeDay(ipo.closeDate, now);
      if (rel === "today") return "Closes today";
      if (rel) return `Closes ${rel} (${formatDate(ipo.closeDate)})`;
      return ipo.closeDate ? `Open until ${formatDate(ipo.closeDate)}` : "Open now";
    }
    case "upcoming": {
      const rel = relativeDay(ipo.openDate, now);
      if (rel === "today") return "Opens today";
      if (rel) return `Opens ${rel} (${formatDate(ipo.openDate)})`;
      return ipo.openDate ? `Opens ${formatDate(ipo.openDate)}` : "Upcoming";
    }
    default:
      return "Closed — allotment pending";
  }
}

/**
 * A listing that went badly is information, so it carries the full negative
 * colour — the same treatment the Past tab uses. No softening.
 */
function listedColor(gainPct: number): string {
  if (gainPct > 0) return "var(--positive)";
  if (gainPct < 0) return "var(--negative)";
  return "var(--dim)";
}

/** Desktop column widths, shared with IpoListHeader so figures line up. */
const COL = {
  // Wide enough for "₹1,065–₹1,120", a four-digit band.
  price: "sm:w-32",
  // Wide enough for "₹1,455 (+75.37%)", the longest listed figure.
  gmp: "sm:w-32",
  subs: "sm:w-16",
};

/**
 * On a phone the label sits above the figure, because there is no room for a
 * column header. From `sm` the header carries the labels and the cell shows
 * only the number, right-aligned into its column.
 *
 * Every row uses the same three columns. A column that changes meaning between
 * rows stops the list being a table — the header ends up naming one thing while
 * the cell beneath shows another, and the rows no longer align. Anything that
 * varies per row belongs on the meta line under the name, not in the grid.
 */
function Stat({
  label,
  icon: Icon,
  className,
  children,
}: {
  label: string;
  /** Small mark beside the label. It sits in `dim`, never the accent — these
   *  aid scanning, they are not decoration. */
  icon?: React.ComponentType<{ size?: number; weight?: "regular"; className?: string }>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0 text-left sm:text-right", className)}>
      <div className="flex items-center gap-1 text-[11px] text-dim sm:hidden">
        {Icon && <Icon size={12} weight="regular" aria-hidden className="shrink-0" />}
        {label}
      </div>
      <div className="num mt-0.5 truncate text-[13px] sm:mt-0 sm:text-[14px]">{children}</div>
    </div>
  );
}

/** Column labels, desktop only — on mobile each cell carries its own. */
function HeaderCell({
  label,
  icon: Icon,
  className,
}: {
  label: string;
  icon: React.ComponentType<{ size?: number; weight?: "regular"; className?: string }>;
  className: string;
}) {
  return (
    <div className={cn("flex items-center justify-end gap-1 text-[11px] text-dim", className)}>
      <Icon size={12} weight="regular" aria-hidden className="shrink-0" />
      {label}
    </div>
  );
}

export function IpoListHeader() {
  return (
    <div className="hidden items-center gap-4 px-4 pb-2 sm:flex" aria-hidden>
      <div className="min-w-0 flex-1" />
      <div className="flex shrink-0 items-center gap-4">
        <HeaderCell label="Issue price" icon={CurrencyInrIcon} className={COL.price} />
        {/* An issue that has listed shows the price it listed at here instead
            of a premium that has been superseded, so the label covers both. */}
        <HeaderCell label="Buzz / Listed" icon={TrendUpIcon} className={COL.gmp} />
        <HeaderCell label="Subs" icon={UsersIcon} className={COL.subs} />
      </div>
      <span className="w-4 shrink-0" />
    </div>
  );
}

export function IpoRow({
  ipo,
  pans,
  panStoreReady,
  open,
  scrollOnOpen,
  onToggle,
  onWatch,
}: {
  ipo: IpoListItem;
  pans: PanEntry[];
  panStoreReady: boolean;
  /** Owned by IpoList, not local state — so opening one row can close
   *  whichever other one was open. */
  open: boolean;
  /** True only when this open replaced a different row that was already
   *  open. Opening the first row from a fully closed list shouldn't move the
   *  page at all — it's already exactly where the user tapped it; scrolling
   *  only earns its place once a switch has shifted the layout around. */
  scrollOnOpen: boolean;
  onToggle: () => void;
  /** Starred: the list moves to where the row now sits, at the top. */
  onWatch?: () => void;
}) {
  const panelId = useId();
  // Shared with the tabs, so the status line and the tab move to a new day in
  // the same render.
  const today = useToday();
  const rowRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const accordion = useAccordionHeight(open, detailRef);

  // The panel's contents exist only while open, plus long enough to animate
  // closed. Every collapsed row used to render its full allotment panel —
  // one PAN line per saved PAN — invisibly, on every visit to the list.
  const [prevOpen, setPrevOpen] = useState(open);
  const [closing, setClosing] = useState(false);
  if (prevOpen !== open) {
    setPrevOpen(open);
    setClosing(!open);
  }
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => setClosing(false), 350);
    return () => clearTimeout(t);
  }, [closing]);
  const showBody = open || closing;

  // Bring the row to the top of the viewport as it opens, so the expanded
  // content actually fits on screen instead of running off the bottom of a
  // row that opened wherever it happened to be scrolled to.
  //
  // scrollOnOpen only fires on a switch, which also collapses whichever row
  // was open before. If that row sits above this one, its own close
  // transition is still shrinking it and pulling this row upward for the
  // next 300ms — scrolling immediately targets where the row is *right now*,
  // not where it settles once that collapse finishes, which is exactly the
  // "close but not quite aligned" mismatch this was producing. Waiting for
  // that transition (matches --dur-accordion) means the layout has already
  // settled by the time this aims at it.
  useEffect(() => {
    if (!open || !scrollOnOpen) return;
    const t = setTimeout(() => {
      rowRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 300);
    return () => clearTimeout(t);
  }, [open, scrollOnOpen]);

  // The allotment call keys off the REGISTRAR slug, which differs from the
  // market slug this row is otherwise identified by.
  const registrarSlug = ipo.allotment.available ? ipo.allotment.ipo : undefined;
  const check = useAllotmentCheck(registrarSlug, { slug: ipo.slug, name: ipo.name, lotSize: ipo.lotSize });

  // Coloured by the premium's sign, so a quote with no percentage yet (no
  // price announced) still reads as positive or negative.
  const expected = expectedGain(ipo);
  const gain = expected.kind === "gmp" ? (ipo.estGainPct ?? ipo.gmp ?? 0) : (expected.pct ?? 0);
  const gainColor = gain > 0 ? "var(--positive)" : gain < 0 ? "var(--negative)" : "var(--dim)";
  // Listed either way: with a published debut price, or by date alone.
  const hasListed = Boolean(ipo.listing || ipo.listedOn);
  // The full band when the detail scrape has reached this IPO, else the
  // calendar's cap price. Both go through the same formatter, so a fixed-price
  // issue and a two-ended band render consistently.
  const issuePrice = formatPriceBand(ipo.priceBand);

  return (
    <div ref={rowRef} className="scroll-mt-3 border-t border-border first:border-t-0">
      {/* The star sits beside the row's button, not inside it: a button cannot
          hold another. */}
      <div className="relative flex items-stretch hover:bg-row-hover">
      <WatchStar slug={ipo.slug} name={ipo.name} onWatch={onWatch} />
      {/* Mobile-first: identity on one line, the three figures on their own row
          beneath it so all of them fit at 390px. From `sm` there is room to put
          the figures inline and the labels move to the sticky column header. */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex min-w-0 flex-1 flex-col gap-2.5 px-3 py-3 text-left sm:flex-row sm:items-center sm:gap-4 sm:pr-4 sm:pl-0"
      >
        <div className="flex min-w-0 items-center gap-3 sm:flex-1">
          <IpoLogo name={ipo.name} src={ipo.logo} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium">{ipo.name}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-dim">
              <span>{stateLine(ipo, today)}</span>
              <span aria-hidden>·</span>
              <span className="shrink-0">{boardLabel(ipo)}</span>
            </div>
          </div>
          {/* Room for the star, which sits over this spot on a phone. */}
          <span className="w-8 shrink-0 sm:hidden" aria-hidden />
          <CaretDownIcon
            size={14}
            weight="bold"
            aria-hidden
            className="w-4 shrink-0 text-dim transition-transform duration-200 sm:hidden"
            style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}
          />
        </div>

        {/* One set of columns for every row, always in the same order and
            meaning, so the header is true of every line beneath it. */}
        <div className="grid grid-cols-3 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-4">
          <Stat label="Issue price" icon={CurrencyInrIcon} className={COL.price}>
            {ipo.listing ? `₹${inr(ipo.listing.issuePrice)}` : (issuePrice ?? "—")}
          </Stat>

          {/* Before listing: the premium, as the source prints it. Once listed,
              the premium was only a forecast, so the cell reports what really
              happened: the price it listed at and the move from the issue
              price, green for a gain and red for a loss. */}
          {hasListed ? (
            <Stat label="Listed at" icon={TagIcon} className={COL.gmp}>
              {ipo.listing ? (
                <span style={{ color: listedColor(ipo.listing.gainPct) }}>
                  ₹{inr(ipo.listing.price)}
                  <span className="block text-[11px] min-[360px]:inline"> ({signedPct(ipo.listing.gainPct)})</span>
                </span>
              ) : (
                <span className="text-dim">—</span>
              )}
            </Stat>
          ) : (
            <Stat label={ipo.gmp !== null ? "Buzz" : "Est. gain"} icon={TrendUpIcon} className={COL.gmp}>
              {ipo.gmp === null ? (
                ipo.listingEstimate ? (
                  // Estimated from subscription (no source quotes GMP any
                  // more): the typical gain, with the middle half beneath.
                  <span
                    style={{ color: gainColor }}
                    title={`What past IPOs subscribed like this one gained on listing${ipo.listingEstimate.final ? "" : ". Subscription so far: it usually rises a lot before bidding closes"}`}
                  >
                    ~{wholePct(ipo.listingEstimate.median)}
                    <span className="block text-[11px] text-dim">
                      {pctRange(ipo.listingEstimate.low, ipo.listingEstimate.high)}
                      {!ipo.listingEstimate.final && <span className="hidden sm:inline"> so far</span>}
                    </span>
                  </span>
                ) : (
                  "—"
                )
              ) : (
                <span style={{ color: gainColor }}>
                  ₹{inr(ipo.gmp)}
                  {ipo.estGainPct !== null && (
                    <span className="block text-[11px] min-[360px]:inline"> ({signedPct(ipo.estGainPct)})</span>
                  )}
                </span>
              )}
            </Stat>
          )}

          <Stat label="Subs" icon={UsersIcon} className={COL.subs}>
            {ipo.subscription?.overall != null ? times(ipo.subscription.overall) : "—"}
          </Stat>
        </div>

        <CaretDownIcon
          size={14}
          weight="bold"
          aria-hidden
          className="hidden w-4 shrink-0 text-dim transition-transform duration-200 sm:block"
          style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}
        />
      </button>
      </div>

      <div id={panelId} style={accordion.outerStyle} inert={accordion.inert} role="region">
        <div ref={detailRef} style={accordion.innerStyle}>
          {showBody && (
            <div className="border-t border-border px-3 pb-3 sm:px-4 sm:pb-4">
              {/* Allotment first: checking a result is what the product is for. */}
              <ExpandedBody ipo={ipo} today={today} pans={pans} panStoreReady={panStoreReady} check={check} />
              {/* Open, or closed and awaiting results: the time to say "I applied". */}
              {!allotmentPublished(ipo, today) && derivePhase(ipo, today) !== "upcoming" && <ApplyMarker ipo={ipo} />}
              {/* Still awaited and not listed: worth a heads-up when it lands. */}
              {!allotmentPublished(ipo, today) && !ipo.listing && <AllotmentAlert ipo={ipo} />}
              <IpoDetailPanel ipo={ipo} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Watch an IPO: starred, it stays at the top of whichever tab it is in. On a
 * phone it sits by the row's arrow, over room the name line leaves for it, so
 * the figures beneath keep the full width; from `sm` up it is a column of its
 * own at the row's start.
 */
function WatchStar({ slug, name, onWatch }: { slug: string; name: string; onWatch?: () => void }) {
  const { watched, toggle } = useWatchlist();
  const on = watched.has(slug);
  return (
    <button
      type="button"
      onClick={() => {
        toggle(slug);
        if (!on) onWatch?.();
      }}
      aria-pressed={on}
      aria-label={on ? `Stop watching ${name}` : `Watch ${name}`}
      title={on ? "Watching — kept at the top" : "Watch — keep at the top"}
      className="absolute top-3 right-8 z-1 grid size-9 place-items-center sm:static sm:size-auto sm:w-10 sm:shrink-0"
    >
      <StarIcon
        size={16}
        weight={on ? "fill" : "regular"}
        className={on ? "" : "text-dim opacity-60 transition-opacity hover:opacity-100"}
        style={on ? { color: "var(--highlight)" } : undefined}
        aria-hidden
      />
    </button>
  );
}

function ExpandedBody({
  ipo,
  today,
  pans,
  panStoreReady,
  check,
}: {
  ipo: IpoListItem;
  today: Date;
  pans: PanEntry[];
  panStoreReady: boolean;
  check: ReturnType<typeof useAllotmentCheck>;
}) {
  // Still awaited, wherever it will be checked: a button now could only fail,
  // so the row shows where the issue stands and opens the check once it can.
  if (!allotmentPublished(ipo, today)) return <AwaitingAllotment ipo={ipo} now={today} />;

  // Not every IPO can be checked in-app — only issues in a registrar we query,
  // once that registrar lists them. For the rest, the registrar's official
  // status page is the next best thing, so link straight to it rather than
  // leaving a dead end.
  if (!ipo.allotment.available) {
    const reg = ipo.registrar;
    if (!reg?.url) {
      return (
        <p className="pt-3 text-[13px] text-dim">
          No registrar has published allotment for this IPO yet. It becomes checkable here once one
          does — usually a day or two after the issue closes.
        </p>
      );
    }
    return (
      <div
        className="mt-3 rounded-card border border-border p-3"
        style={{ background: "radial-gradient(140% 100% at 100% 0%, var(--accent-soft), var(--surface) 55%)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex min-w-0 items-center gap-2 text-[14px] font-medium">
            <span
              className="grid size-6 shrink-0 place-items-center rounded-control"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              aria-hidden
            >
              <SealCheckIcon size={14} weight="bold" />
            </span>
            Check allotment
          </h3>
          <a
            href={reg.url}
            aria-label="Check PAN (opens the registrar's site in a new tab)"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border px-3 text-[12px] font-medium"
            style={{ background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" }}
          >
            Check PAN
            <ArrowSquareOutIcon size={12} weight="bold" aria-hidden />
          </a>
        </div>
      </div>
    );
  }

  if (!panStoreReady) {
    return <div className="aw-skeleton mt-3 h-9 w-48 rounded-control" />;
  }

  if (pans.length === 0) return <QuickCheck check={check} />;

  return (
    <div
      className="mt-3 rounded-card border border-border p-3"
      style={{
        background:
          "radial-gradient(140% 100% at 100% 0%, var(--accent-soft), var(--surface) 55%)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[14px] font-medium">
          <span
            className="grid size-6 shrink-0 place-items-center rounded-control"
            style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            aria-hidden
          >
            <SealCheckIcon size={14} weight="bold" />
          </span>
          Check allotment
        </h3>

        {/* The action sits with the heading rather than after the list: with
            several PANs saved it was otherwise pushed off the bottom. */}
        <Button
          variant="primary"
          size="sm"
          className="h-8 px-3 text-[12px] sm:h-8 sm:px-3"
          onClick={() => check.run(pans)}
          disabled={check.isRunning}
        >
          {check.isRunning && (
            <ArrowClockwiseIcon size={14} weight="bold" className="animate-spin" aria-hidden />
          )}
          {check.isRunning
            ? "Checking…"
            : check.hasRun
              ? "Check again"
              : `Check ${pans.length} ${pans.length === 1 ? "PAN" : "PANs"}`}
        </Button>
      </div>

      <ul className="mt-3 space-y-1.5">
        {pans.map((p, i) => (
          <PanResult key={p.id} entry={p} state={check.results[p.id]} index={i} />
        ))}
      </ul>

      <p className="mt-2.5 text-[11px] text-dim">
        Sent to the registrar for this check only. Never stored.
      </p>
    </div>
  );
}
