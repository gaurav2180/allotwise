"use client";

import { useEffect } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FROM_LIST_KEY, gmpHistoryQuery, gmpHref } from "@/hooks/use-gmp-history";
import { GmpSparkline } from "@/components/gmp-sparkline";
import { AllotmentChances } from "@/components/allotment-chances";
import {
  ArrowClockwiseIcon,
  BankIcon,
  CalendarBlankIcon,
  CalendarCheckIcon,
  CalendarXIcon,
  CaretRightIcon,
  MoneyIcon,
  StackIcon,
  StorefrontIcon,
  TrendUpIcon,
} from "@phosphor-icons/react";
import type { IpoListItem, ListingEstimate } from "@/lib/schemas";
import {
  expectedProfitPerLot,
  formatIssueSize,
  listingGainPerLot,
  formatLongDate,
  formatPriceBand,
  inr,
  pctRange,
  times,
  wholePct,
} from "@/lib/utils";

type Icon = React.ComponentType<{ size?: number; weight?: "regular"; className?: string }>;

function Fact({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: Icon;
  label: string;
  value: string | null;
  color?: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 py-3">
      <Icon size={16} weight="regular" className="mt-0.5 shrink-0 text-dim" />
      <div className="min-w-0">
        <div className="text-[12px] text-dim">{label}</div>
        <div className="num mt-0.5 truncate text-[15px] font-medium" style={color ? { color } : undefined}>
          {value ?? "—"}
        </div>
      </div>
    </div>
  );
}

/** The button's icon, swapped for a spinner the instant it is tapped, so a slow
 *  first load never looks like an ignored tap. Must render inside the Link. */
function DaywiseIcon() {
  const { pending } = useLinkStatus();
  return pending ? (
    <ArrowClockwiseIcon size={14} weight="bold" className="shrink-0 animate-spin text-dim" aria-hidden />
  ) : (
    <CaretRightIcon
      size={14}
      weight="bold"
      className="shrink-0 text-dim transition-transform duration-200 group-hover:translate-x-0.5"
      aria-hidden
    />
  );
}

const signColor = (n: number | null) =>
  n === null || n === 0 ? undefined : n > 0 ? "var(--positive)" : "var(--negative)";

/**
 * The issue at a glance: lot, price, estimated profit, size and the four
 * dates. Everything is on the row already, so nothing is fetched here.
 */
/**
 * The expected listing gain, said in words with its basis: which past issues
 * it comes from and how often those lost. Stands in for Buzz on an issue with
 * none; beside Buzz it is shown short, as a second opinion (SubscriptionCheck).
 */
function EstimateNote({ ipo, estimate }: { ipo: IpoListItem; estimate: ListingEstimate }) {
  const [lo, hi] = estimate.similarSubscription;
  const board = ipo.board === "sme" ? "SME" : "mainboard";
  return (
    <div className="-mx-2 mb-1 rounded-control px-2 py-2">
      <div className="flex items-baseline gap-3">
        <span className="shrink-0 text-[12px] text-dim">Expected listing gain</span>
        <span className="num min-w-0 flex-1 text-[13px] font-medium" style={{ color: signColor(estimate.median) }}>
          {pctRange(estimate.low, estimate.high)}
          <span className="ml-1.5 text-[11px] font-normal text-dim">typical {wholePct(estimate.median)}</span>
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-dim">
        How the {estimate.sample} past {board} IPOs subscribed closest to this one ({times(lo)} to {times(hi)}) listed:
        the middle half gained {pctRange(estimate.low, estimate.high)}
        {estimate.lossShare > 0
          ? `, and ${Math.round(estimate.lossShare * 100)}% listed below their issue price.`
          : ", and none listed below its issue price."}{" "}
        {estimate.final
          ? `Based on the final subscription of ${times(estimate.subscription)}.`
          : estimate.closesToday
            ? `Based on ${times(estimate.subscription)} so far: bidding closes today, and most institutional bids come on the last day.`
            : `Based on ${times(estimate.subscription)} so far. Subscription usually rises a lot before bidding closes${ipo.closeDate ? ` on ${formatLongDate(ipo.closeDate)}` : ""}, most of all on the last day, so an early estimate tends to understate.`}{" "}
        Not Buzz: an estimate from subscription alone.
      </p>
    </div>
  );
}

/**
 * Beside Buzz: what past issues subscribed like this one went on to do. One
 * line, so it reads as a cross-check on the premium rather than a rival figure.
 */
function SubscriptionCheck({ ipo, estimate }: { ipo: IpoListItem; estimate: ListingEstimate }) {
  const board = ipo.board === "sme" ? "SME" : "mainboard";
  return (
    <div className="-mx-2 mb-1 rounded-control px-2 py-2">
      <div className="flex items-baseline gap-3">
        <span className="shrink-0 text-[12px] text-dim">Subscription says</span>
        <span className="num min-w-0 flex-1 text-[13px] font-medium" style={{ color: signColor(estimate.median) }}>
          {pctRange(estimate.low, estimate.high)}
          <span className="ml-1.5 text-[11px] font-normal text-dim">typical {wholePct(estimate.median)}</span>
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-dim">
        How the middle half of {estimate.sample} past {board} IPOs subscribed like this one ({times(estimate.subscription)}
        {estimate.final ? "" : " so far"}) listed. A cross-check on Buzz, not a forecast.
      </p>
    </div>
  );
}

export function IpoDetailPanel({ ipo }: { ipo: IpoListItem }) {
  // Once listed, what a lot really made replaces what the premium forecast.
  const listed = Boolean(ipo.listing);
  const profit = listed ? listingGainPerLot(ipo.lotSize, ipo.listing) : expectedProfitPerLot(ipo);
  const estimate = !listed && ipo.gmp === null ? ipo.listingEstimate : null;
  const crossCheck = !listed && ipo.gmp !== null ? ipo.listingEstimate : null;
  const router = useRouter();

  // Opening a row is the signal someone may open the GMP page next, so both
  // the page and its history start loading now. The history also feeds the
  // sparkline below, so it is read here rather than only prefetched.
  useEffect(() => {
    router.prefetch(gmpHref(ipo.slug));
  }, [router, ipo.slug]);
  const history = useQuery(gmpHistoryQuery(ipo.slug));
  const values = history.data?.history.map((p) => p.gmp) ?? [];
  // Issues since 16 Dec 2026 have no day-wise premium to show: no source
  // publishes one. The link stays for older issues that do have a history.
  const showHistory = values.length >= 2 || (history.isPending && ipo.gmp !== null);

  return (
    <div className="pt-2">
      {showHistory && (
      <Link
        href={gmpHref(ipo.slug)}
        onClick={() => {
          try {
            sessionStorage.setItem(FROM_LIST_KEY, ipo.slug);
          } catch {}
        }}
        className="group -mx-2 flex items-center gap-3 rounded-control px-2 py-2 transition-colors duration-150 hover:bg-row-hover"
      >
        <span className="shrink-0 text-[12px] text-dim">Buzz history</span>
        <span className="num min-w-0 flex-1 truncate text-[13px] font-medium">
          {values.length >= 2 ? (
            <>
              ₹{inr(values[0])} <span className="text-dim">→</span> ₹{inr(values[values.length - 1])}
              <span className="ml-1.5 text-[11px] font-normal text-dim">{values.length}d</span>
            </>
          ) : history.isPending ? (
            <span className="aw-skeleton inline-block h-3 w-20 rounded-pill align-middle" />
          ) : (
            <span className="font-normal text-dim">Day-wise Buzz</span>
          )}
        </span>
        {values.length >= 2 && <GmpSparkline values={values} width={56} height={18} />}
        <DaywiseIcon />
      </Link>
      )}

      {estimate && <EstimateNote ipo={ipo} estimate={estimate} />}
      {crossCheck && <SubscriptionCheck ipo={ipo} estimate={crossCheck} />}

      <AllotmentChances ipo={ipo} />

      <div className="grid grid-cols-2 gap-x-4 divide-y divide-border border-t border-border [&>*:nth-child(2)]:border-t-0">
        <Fact icon={StackIcon} label="Lot Size" value={ipo.lotSize ? inr(ipo.lotSize) : null} />
        <Fact icon={MoneyIcon} label="Price Range" value={formatPriceBand(ipo.priceBand)} />
        <Fact
          icon={TrendUpIcon}
          label={listed ? "Listing Gain / Lot" : estimate ? "Typical Gain / Lot" : "Est. Profit / Lot"}
          value={profit !== null ? `${profit < 0 ? "−" : ""}₹${inr(Math.abs(profit))}` : null}
          color={signColor(profit)}
        />
        <Fact icon={BankIcon} label="Issue Size" value={formatIssueSize(ipo.issueSize)} />
        <Fact icon={CalendarBlankIcon} label="Open Date" value={formatLongDate(ipo.openDate)} />
        <Fact icon={CalendarXIcon} label="Close Date" value={formatLongDate(ipo.closeDate)} />
        <Fact icon={CalendarCheckIcon} label="Allotment" value={formatLongDate(ipo.allotmentDate)} />
        <Fact icon={StorefrontIcon} label="Listing" value={formatLongDate(ipo.listingDate)} />
      </div>

      <p className="mt-2 text-[11px] text-dim">
        {listed
          ? "Listing gain is lot size × (listing price − issue price), before any later move in the share price."
          : estimate
            ? "Typical gain is lot size × issue price × the typical listing gain above. An estimate, not a promise."
            : ipo.gmp !== null
              ? "Est. profit is lot size × Buzz. Buzz is unofficial and moves daily."
              : "The expected listing gain appears once bidding opens, from how many times the issue is subscribed."}{" "}
        <Link href="/disclaimer" className="underline underline-offset-2 hover:no-underline">
          Disclaimer
        </Link>
      </p>
    </div>
  );
}
