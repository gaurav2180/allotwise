import { LightbulbIcon } from "@phosphor-icons/react";
import type { IpoListItem } from "@/lib/schemas";
import { chanceFromTimes, type Chance } from "@/lib/odds";
import { derivePhase } from "@/lib/utils";

const times = (n: number) => `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}×`;

/** Up to this many, the odds are drawn as dots; beyond it, as a sliver of a bar. */
const MAX_DOTS = 12;

/**
 * The odds as a picture: one lit dot among N for "1 in N", every dot lit when
 * everyone gets a lot, and for long odds a bar with the winning share filled
 * (never thinner than a visible sliver).
 */
function OddsPicture({ chance }: { chance: Chance }) {
  if (chance.kind === "one-in" && chance.n > MAX_DOTS) {
    return (
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-pill bg-chip" aria-hidden>
        <div className="h-full rounded-pill" style={{ width: `max(4px, ${100 / chance.n}%)`, background: "var(--accent)" }} />
      </div>
    );
  }
  const n = chance.kind === "all" ? 5 : chance.n;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const lit = chance.kind === "all" || i === 0;
        return (
          <span
            key={i}
            className="size-2 rounded-pill"
            style={{ background: lit ? "var(--accent)" : "var(--chip-bg)", boxShadow: lit ? "none" : "inset 0 0 0 1px var(--border)" }}
          />
        );
      })}
    </div>
  );
}

function OddsCard({ label, range, chance, subscribed }: { label: string; range: string; chance: Chance; subscribed: number }) {
  return (
    <div
      className="min-w-0 rounded-control border border-border p-3"
      style={{ background: "radial-gradient(120% 100% at 100% 0%, var(--accent-soft), var(--surface) 60%)" }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-medium">{label}</span>
        <span className="text-[10px] text-dim">{range}</span>
      </div>
      <div className="mt-1.5 text-[18px] leading-tight font-semibold tracking-tight">
        {chance.kind === "all" ? (
          "Everyone"
        ) : (
          <>
            1 <span className="text-[13px] font-medium text-dim">in</span>{" "}
            <span className="num">{chance.n.toLocaleString("en-IN")}</span>
          </>
        )}
      </div>
      <OddsPicture chance={chance} />
      <div className="num mt-2 text-[11px] text-dim">{times(subscribed)} subscribed</div>
    </div>
  );
}

/**
 * "1 in 5 retail applications get a lot": the chance of an allotment, read
 * from how many times each category is subscribed (see lib/odds.ts for why
 * that is the right reading), as a card per category with the odds drawn.
 * Retail first, as most readers apply there; small HNI beside it where the
 * issue has that category. While bidding is open the figures are live and
 * the heading says so.
 */
export function AllotmentChances({ ipo }: { ipo: IpoListItem }) {
  const c = ipo.subscriptionCategories;
  const retail = chanceFromTimes(c?.rii);
  if (!c || !retail) return null;
  const shni = chanceFromTimes(c.shni);
  const live = derivePhase(ipo) === "open";

  return (
    <section className="border-t border-border py-3" aria-label="Chance of an allotment">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold">Chance of an allotment</h3>
        {live && <span className="text-[11px] text-dim">so far, while bidding is open</span>}
      </div>
      <div className={shni ? "mt-2.5 grid grid-cols-2 gap-2" : "mt-2.5 grid grid-cols-1 gap-2 sm:max-w-[50%]"}>
        <OddsCard label="Retail" range="up to ₹2L" chance={retail} subscribed={c.rii!} />
        {shni && <OddsCard label="Small HNI" range="₹2L–₹10L" chance={shni} subscribed={c.shni!} />}
      </div>
      <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-dim">
        <LightbulbIcon size={13} weight="fill" className="mt-px shrink-0" style={{ color: "var(--highlight)" }} aria-hidden />
        <span>
          Lots go by lottery. More lots don&rsquo;t improve the odds;{" "}
          <span className="font-medium text-text">more family PANs do.</span>
        </span>
      </p>
    </section>
  );
}
