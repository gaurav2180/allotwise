"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircleIcon, MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { usePans } from "@/hooks/use-pans";
import { maskedBesideLabel } from "@/lib/pan";
import type { IpoListItem } from "@/lib/schemas";
import { useApplications } from "@/lib/tracking";
import { cn } from "@/lib/utils";

const buttonStyle = { background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" };

/**
 * "I applied": which saved PANs applied to this IPO, and for how many lots, so
 * My IPOs can follow it from application to listing. Results fill it in by
 * themselves once checked; this is for saying so before then.
 */
export function ApplyMarker({ ipo }: { ipo: IpoListItem }) {
  const { pans, ready } = usePans();
  const { apps, mark } = useApplications();
  const app = apps.find((a) => a.slug === ipo.slug);
  const [editing, setEditing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [lots, setLots] = useState(1);

  if (!ready) return null;

  const start = () => {
    setChosen(app ? Object.keys(app.pans) : pans.length === 1 ? [pans[0].id] : []);
    setLots(app ? Math.max(...Object.values(app.pans).map((p) => p.lots)) : 1);
    setEditing(true);
  };
  const save = () => {
    mark(ipo.slug, ipo.name, chosen, lots);
    setEditing(false);
  };

  const box = "mt-3 rounded-card border border-border bg-surface p-3";

  if (!pans.length) {
    return (
      <div className={cn(box, "text-[12px] text-dim")}>
        Applied? <Link href="/pans" className="font-medium text-text underline underline-offset-2">Save your PAN</Link> to
        follow this application in My IPOs.
      </div>
    );
  }

  if (!editing) {
    const count = app ? Object.keys(app.pans).length : 0;
    return (
      <div className={cn(box, "flex items-center justify-between gap-3")}>
        <div className="min-w-0 text-[13px]">
          {app ? (
            <span className="inline-flex items-center gap-1.5">
              <CheckCircleIcon size={16} weight="fill" style={{ color: "var(--positive)" }} aria-hidden />
              Applied from {count} PAN{count === 1 ? "" : "s"}
            </span>
          ) : (
            <span className="text-dim">Applied for this IPO?</span>
          )}
        </div>
        <button
          type="button"
          onClick={start}
          className="inline-flex h-8 shrink-0 items-center rounded-control border px-3 text-[12px] font-medium"
          style={buttonStyle}
        >
          {app ? "Edit" : "Mark applied"}
        </button>
      </div>
    );
  }

  return (
    <div className={box} role="group" aria-label="Which PANs applied">
      <div className="text-[13px] font-medium">Which PANs applied?</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {pans.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => setChosen((c) => (on ? c.filter((x) => x !== p.id) : [...c, p.id]))}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-pill border px-3 text-[12px] font-medium transition-colors",
                on ? "border-transparent bg-chip text-text" : "border-border text-dim"
              )}
            >
              {on && <CheckCircleIcon size={13} weight="fill" style={{ color: "var(--positive)" }} aria-hidden />}
              <span className={maskedBesideLabel(p) ? undefined : "num"}>{p.label}</span>
              {maskedBesideLabel(p) && <span className="num font-normal text-dim">{maskedBesideLabel(p)}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="text-[12px] text-dim">Lots per PAN</span>
        <div className="inline-flex items-center rounded-control border border-border">
          <button
            type="button"
            aria-label="Fewer lots"
            onClick={() => setLots((n) => Math.max(1, n - 1))}
            className="grid size-8 place-items-center text-dim hover:text-text"
          >
            <MinusIcon size={13} weight="bold" />
          </button>
          <span className="num w-7 text-center text-[13px] font-medium" aria-live="polite">
            {lots}
          </span>
          <button
            type="button"
            aria-label="More lots"
            onClick={() => setLots((n) => Math.min(999, n + 1))}
            className="grid size-8 place-items-center text-dim hover:text-text"
          >
            <PlusIcon size={13} weight="bold" />
          </button>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={save}
          className="inline-flex h-8 items-center rounded-control border px-3 text-[12px] font-medium"
          style={buttonStyle}
        >
          {chosen.length ? "Save" : app ? "Remove" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="inline-flex h-8 items-center rounded-control px-3 text-[12px] text-dim hover:text-text"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
