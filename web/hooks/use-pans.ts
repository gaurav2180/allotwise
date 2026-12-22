"use client";

import { useCallback, useSyncExternalStore } from "react";
import { loadPans, savePans, newPanId, type PanEntry } from "@/lib/pan";

const CHANGED_EVENT = "allotwise:pans-changed";
const EVENTS = [CHANGED_EVENT, "storage"] as const;

/*
 * The saved PANs as an external store over localStorage. The snapshot is
 * cached and replaced only when something announces a change, because
 * useSyncExternalStore needs the same array back on every read in between.
 */
let snapshot: PanEntry[] | null = null;
const EMPTY: PanEntry[] = [];

function subscribe(onChange: () => void) {
  // Read afresh on mount: another tab may have changed it while none listened.
  snapshot = null;
  const changed = () => {
    snapshot = null;
    onChange();
  };
  for (const e of EVENTS) window.addEventListener(e, changed);
  return () => {
    for (const e of EVENTS) window.removeEventListener(e, changed);
  };
}

const getSnapshot = () => (snapshot ??= loadPans());
// null on the server and while hydrating: "not read yet", not "empty".
const getServerSnapshot = () => null;

/**
 * The saved-PAN list, backed by localStorage.
 *
 * `ready` distinguishes "still reading storage" from "storage is genuinely
 * empty" — the main screen shows different things for those two, so they must
 * not be conflated during the first paint.
 */
export function usePans() {
  const stored = useSyncExternalStore<PanEntry[] | null>(subscribe, getSnapshot, getServerSnapshot);
  const pans = stored ?? EMPTY;
  const ready = stored !== null;

  const commit = useCallback((next: PanEntry[]) => {
    savePans(next);
    // Every mounted consumer, in this tab; other tabs hear "storage".
    window.dispatchEvent(new Event(CHANGED_EVENT));
  }, []);

  const add = useCallback(
    (label: string, pan: string) => {
      const current = loadPans();
      if (current.some((p) => p.pan === pan)) return { ok: false as const, reason: "duplicate" as const };
      commit([...current, { id: newPanId(), label, pan }]);
      return { ok: true as const };
    },
    [commit]
  );

  const remove = useCallback(
    (id: string) => commit(loadPans().filter((p) => p.id !== id)),
    [commit]
  );

  const rename = useCallback(
    (id: string, label: string) =>
      commit(loadPans().map((p) => (p.id === id ? { ...p, label } : p))),
    [commit]
  );

  return { pans, ready, add, remove, rename };
}
