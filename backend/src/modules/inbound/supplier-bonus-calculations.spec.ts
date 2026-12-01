import {
  calculateAllocatedBonusCost,
  calculateAllocatedBonusCostFromReferenceValue,
  calculateBonusEntitlement,
  calculateCumulativeAllocatedCost,
  calculateEligiblePurchaseQuantityDus,
  calculateEligiblePurchaseValue,
  convertBaseQuantityToDus,
} from "./supplier-bonus-calculations";

describe("supplier bonus calculations", () => {
  it("awards only full target multiples", () => {
    expect(calculateBonusEntitlement(1_900, 1_000, 50)).toBe(50);
    expect(calculateBonusEntitlement(999.99, 1_000, 50)).toBe(0);
    expect(calculateBonusEntitlement(2_000, 1_000, 50)).toBe(100);
    expect(calculateBonusEntitlement(999, 1_000, 50)).toBe(0);
  });

  it("sums dus across products and nets returns without going below zero", () => {
    expect(calculateEligiblePurchaseQuantityDus([300, 600, 1_000], 0)).toBe(
      1_900,
    );
    expect(calculateEligiblePurchaseQuantityDus([500, 600], 100)).toBe(1_000);
    expect(calculateEligiblePurchaseQuantityDus([100], 200)).toBe(0);
  });

  it("normalizes different product pack sizes to physical dus", () => {
    const totalDus = calculateEligiblePurchaseQuantityDus(
      [
        convertBaseQuantityToDus(300 * 60, 60),
        convertBaseQuantityToDus(600 * 50, 50),
        convertBaseQuantityToDus(1_000 * 100, 100),
      ],
      0,
    );
    expect(totalDus).toBe(1_900);
    expect(calculateBonusEntitlement(totalDus, 1_000, 50)).toBe(50);
  });

  it("nets approved returns against eligible DPP without going below zero", () => {
    expect(calculateEligiblePurchaseValue([1_200_000, 800_000], 300_000)).toBe(
      1_700_000,
    );
    expect(calculateEligiblePurchaseValue([1_200_000], 1_500_000)).toBe(0);
  });

  it("allocates eligible purchase cost by relative reference value", () => {
    expect(calculateAllocatedBonusCost(1_000_000, 10_000, 10)).toBe(90_909.09);
    expect(
      calculateAllocatedBonusCostFromReferenceValue(1_000_000, 100_000),
    ).toBe(90_909.09);
  });

  it("keeps partial allocations cumulative and assigns final rounding remainder", () => {
    expect(calculateCumulativeAllocatedCost(100, 1, 3)).toBe(33.33);
    expect(calculateCumulativeAllocatedCost(100, 2, 3)).toBe(66.67);
    expect(calculateCumulativeAllocatedCost(100, 3, 3)).toBe(100);
  });
});
