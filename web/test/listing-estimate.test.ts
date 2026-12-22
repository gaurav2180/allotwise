import { describe, expect, it } from "vitest";
import { calendarRowSchema } from "@/lib/schemas";
import { expectedGain, expectedProfitPerLot, pctRange, profitPerLotFromPct, wholePct } from "@/lib/utils";

const estimate = {
  low: 7,
  median: 15.7,
  high: 28.3,
  lossShare: 0.05,
  sample: 40,
  similarSubscription: [53.7, 75.1] as [number, number],
  subscription: 64.75,
  final: true,
  basis: "subscription",
};

describe("expected listing gain", () => {
  it("uses the premium when a source quotes one, else the estimate", () => {
    expect(expectedGain({ gmp: 18, estGainPct: 6.79, listingEstimate: estimate })).toEqual({ pct: 6.79, kind: "gmp" });
    expect(expectedGain({ gmp: null, estGainPct: null, listingEstimate: estimate })).toEqual({ pct: 15.7, kind: "estimate" });
    expect(expectedGain({ gmp: null, estGainPct: null, listingEstimate: null })).toEqual({ pct: null, kind: null });
  });

  it("prints estimates as whole percents, minus sign included", () => {
    expect(wholePct(15.7)).toBe("+16%");
    expect(wholePct(-2.9)).toBe("−3%");
    expect(wholePct(0.3)).toBe("0%");
    expect(pctRange(-15.7, 6.3)).toBe("−16% to +6%");
  });

  it("works out a lot's typical gain on the cap price", () => {
    // Carlsberg India: 35 shares at ₹425, typical +15.7%.
    expect(profitPerLotFromPct(35, "₹400 to ₹425", 15.7)).toBe(2335);
    expect(profitPerLotFromPct(35, null, 15.7)).toBeNull();
    expect(expectedProfitPerLot({ lotSize: 35, priceBand: "₹425", gmp: null, listingEstimate: estimate })).toBe(2335);
    expect(expectedProfitPerLot({ lotSize: 35, priceBand: "₹425", gmp: 10, listingEstimate: estimate })).toBe(350);
  });

  it("accepts calendar rows with and without an estimate", () => {
    const row = {
      slug: "carlsberg-india",
      name: "Carlsberg India",
      board: "mainboard",
      status: "open",
      openDate: "2026-12-17",
      closeDate: "2026-12-21",
      priceBand: "₹425",
      gmp: null,
      estListingPrice: null,
      estGainPct: null,
      source: "investorgain",
      allotment: { available: false },
    };
    expect(calendarRowSchema.parse(row).listingEstimate).toBeNull();
    expect(calendarRowSchema.parse({ ...row, listingEstimate: estimate }).listingEstimate?.median).toBe(15.7);
  });
});

describe("boardLabel", () => {
  it("names the SME platform when the exchange is known", async () => {
    const { boardLabel } = await import("@/lib/utils");
    expect(boardLabel({ board: "sme", listingExchanges: "NSE SME" })).toBe("NSE SME");
    expect(boardLabel({ board: "sme", listingExchanges: "BSE SME" })).toBe("BSE SME");
    expect(boardLabel({ board: "sme", listingExchanges: null })).toBe("SME");
    expect(boardLabel({ board: "mainboard", listingExchanges: "BSE, NSE" })).toBe("Mainboard");
  });
});
