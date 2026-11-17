import { beforeEach, describe, expect, it } from "vitest";
import { chanceFromTimes, describeChance } from "@/lib/odds";
import { recentResults } from "@/components/todays-results";
import type { AllotmentResponse, IpoListItem } from "@/lib/schemas";

// ---- a minimal browser for the device-storage code, which runs in Node here
const store = new Map<string, string>();
const localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
Object.assign(globalThis, {
  localStorage,
  window: { localStorage, dispatchEvent: () => true, addEventListener() {}, removeEventListener() {} },
});

const { recordCheck, readStored } = await (async () => {
  const t = await import("@/lib/tracking");
  const { readLocal } = await import("@/hooks/use-local-store");
  const { z } = await import("zod");
  return {
    recordCheck: t.recordCheck,
    readStored: (key: string) => readLocal(key, z.any(), null),
  };
})();

describe("chance of an allotment", () => {
  it("reads about 1 in N from N times subscribed", () => {
    expect(chanceFromTimes(17.98)).toEqual({ kind: "one-in", n: 18 });
    expect(describeChance(chanceFromTimes(556.09)!)).toBe("About 1 in 556");
    expect(describeChance(chanceFromTimes(1234.4)!)).toBe("About 1 in 1,234");
  });
  it("says everyone gets a lot at or below 1x", () => {
    expect(chanceFromTimes(0.32)).toEqual({ kind: "all" });
    expect(chanceFromTimes(1)).toEqual({ kind: "all" });
    expect(describeChance({ kind: "all" })).toBe("Every application");
  });
  it("has nothing to say without a figure", () => {
    expect(chanceFromTimes(null)).toBeNull();
    expect(chanceFromTimes(undefined)).toBeNull();
    expect(chanceFromTimes(0)).toBeNull();
  });
  it("never claims better than 1 in 2 once oversubscribed", () => {
    expect(chanceFromTimes(1.2)).toEqual({ kind: "one-in", n: 2 });
  });
});

const ipo = (p: Partial<IpoListItem>) => ({ slug: "x", name: "X", allotment: { available: false }, allotmentDate: null, ...p }) as IpoListItem;

describe("recent results", () => {
  const today = new Date(2026, 10, 17, 12);
  it("takes checkable IPOs whose results came out in the last three days, newest first", () => {
    const rows = [
      ipo({ slug: "today", allotmentDate: "2026-11-17", allotment: { available: true, ipo: "a" } }),
      ipo({ slug: "three-ago", allotmentDate: "2026-11-14", allotment: { available: true, ipo: "b" } }),
      ipo({ slug: "four-ago", allotmentDate: "2026-11-13", allotment: { available: true, ipo: "c" } }),
      ipo({ slug: "tomorrow", allotmentDate: "2026-11-18", allotment: { available: true, ipo: "d" } }),
      ipo({ slug: "not-checkable", allotmentDate: "2026-11-16", allotment: { available: false } }),
      ipo({ slug: "yesterday", allotmentDate: "2026-11-16", allotment: { available: true, ipo: "e" } }),
    ];
    expect(recentResults(rows, today).map((r) => r.slug)).toEqual(["today", "yesterday", "three-ago"]);
  });
});

describe("recording checks for My IPOs", () => {
  const PANS = "allotwise.pans.v1";
  beforeEach(() => {
    store.clear();
    store.set(PANS, JSON.stringify([{ id: "p1", label: "Me", pan: "ABCDE1234F" }]));
  });
  const result = (found: boolean, applied = 0, allotted = 0): AllotmentResponse => ({
      kind: "result",
      ipo: { slug: "jio-platforms", name: "Jio", registrar: "kfintech" },
      pan: "ABCDE****F",
      found,
      summary: found
        ? { status: allotted ? ("allotted" as const) : ("not_allotted" as const), applicationCount: 1, totalSharesApplied: applied, totalSharesAllotted: allotted }
        : null,
      applications: [],
      meta: { checkedAt: "2026-11-17T10:00:00Z", cached: false },
    });

  it("an allotment found is remembered, and the application added with its lots", () => {
    recordCheck({ slug: "jio", name: "Jio Platforms", lotSize: 14 }, "p1", result(true, 28, 14));
    const results = readStored("aw:results:v1") as Record<string, Record<string, { status: string; sharesAllotted: number }>>;
    expect(results.jio.p1.status).toBe("allotted");
    expect(results.jio.p1.sharesAllotted).toBe(14);
    const apps = readStored("aw:applications:v1") as { slug: string; pans: Record<string, { lots: number; confirmed: boolean }> }[];
    expect(apps).toHaveLength(1);
    expect(apps[0].pans.p1).toEqual({ lots: 2, confirmed: true });
  });

  it("no application found is remembered, but adds nothing to My IPOs", () => {
    recordCheck({ slug: "jio", name: "Jio Platforms", lotSize: 14 }, "p1", result(false));
    expect((readStored("aw:results:v1") as Record<string, Record<string, { status: string }>>).jio.p1.status).toBe("not_applied");
    expect(readStored("aw:applications:v1")).toBeNull();
  });

  it("a PAN that is not saved leaves no trace", () => {
    recordCheck({ slug: "jio", name: "Jio Platforms", lotSize: 14 }, "typed-in", result(true, 14, 14));
    expect(readStored("aw:results:v1")).toBeNull();
    expect(readStored("aw:applications:v1")).toBeNull();
  });

  it("stores no PAN, only the saved PAN's id", () => {
    recordCheck({ slug: "jio", name: "Jio Platforms", lotSize: 14 }, "p1", result(true, 14, 14));
    const written = [...store.entries()].filter(([k]) => k !== PANS).map(([, v]) => v).join(" ");
    expect(written).not.toMatch(/[A-Z]{5}\d{4}[A-Z]/);
  });
});
