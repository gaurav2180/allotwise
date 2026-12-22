"use client";

import { BellRingingIcon, BellSimpleIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { useAllotmentAlerts } from "@/hooks/use-allotment-alerts";
import type { IpoListItem } from "@/lib/schemas";

const buttonStyle = { background: "var(--btn-bg)", color: "var(--btn-text)", borderColor: "var(--btn-border)" };

/**
 * "Notify me when allotment is out", for an issue whose results are still
 * awaited. Hidden where this browser cannot receive push at all; on an iPhone
 * in Safari it says to add Allotwise to the Home Screen first, the only way
 * iOS delivers web notifications.
 */
export function AllotmentAlert({ ipo }: { ipo: IpoListItem }) {
  const { ready, support, following, setFollowing, busy, error } = useAllotmentAlerts();
  if (!ready || support === "unsupported") return null;

  const on = following.includes(ipo.slug);
  const box = "mt-3 rounded-card border border-border bg-surface p-3";

  if (support === "install") {
    return (
      <div className={`${box} flex items-start gap-2 text-[12px] text-dim`}>
        <BellSimpleIcon size={15} className="mt-px shrink-0" aria-hidden />
        <span>
          To get a notification when allotment is out, add Allotwise to your Home Screen (Share, then Add to Home
          Screen) and open it from there.
        </span>
      </div>
    );
  }

  return (
    <div className={box}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-[13px]">
          {on ? (
            <span className="inline-flex items-center gap-1.5">
              <CheckCircleIcon size={16} weight="fill" style={{ color: "var(--positive)" }} aria-hidden />
              We&apos;ll notify you when allotment is out
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-dim">
              <BellSimpleIcon size={15} aria-hidden />
              Get notified when allotment is out
            </span>
          )}
        </div>
        {support === "denied" && !on ? (
          <span className="shrink-0 text-[11px] text-dim">Blocked in browser settings</span>
        ) : (
          <button
            type="button"
            disabled={busy}
            aria-pressed={on}
            onClick={() => setFollowing(ipo.slug, !on)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border px-3 text-[12px] font-medium disabled:opacity-60"
            style={buttonStyle}
          >
            {on ? "Turn off" : (<><BellRingingIcon size={13} weight="bold" aria-hidden />Notify me</>)}
          </button>
        )}
      </div>
      {error && (
        <p role="status" className="mt-2 text-[12px]" style={{ color: "var(--negative)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
