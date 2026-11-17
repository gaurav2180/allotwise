import type { CheckResult } from "@/lib/tracking";
import { inr } from "@/lib/utils";

/** A check's outcome in a few words, coloured by what it means for the reader. */
export function ResultChip({ result, lotSize }: { result: CheckResult; lotSize: number | null }) {
  const lots = lotSize ? Math.round(result.sharesAllotted / lotSize) : null;
  const shares = `${inr(result.sharesAllotted)} share${result.sharesAllotted === 1 ? "" : "s"}`;
  const [text, color, bg] =
    result.status === "allotted" || result.status === "partially_allotted"
      ? [
          `Allotted ${lots && lots > 0 ? `${lots} lot${lots === 1 ? "" : "s"} · ${shares}` : shares}`,
          "var(--positive)",
          "var(--positive-soft)",
        ]
      : result.status === "not_allotted"
        ? ["Not allotted", "var(--negative)", "var(--negative-soft)"]
        : ["No application found", "var(--dim)", "var(--chip-bg)"];
  return (
    <span
      className="num inline-flex items-center rounded-pill px-2 py-0.5 text-[12px] font-medium whitespace-nowrap"
      style={{ color, background: bg }}
    >
      {text}
    </span>
  );
}
