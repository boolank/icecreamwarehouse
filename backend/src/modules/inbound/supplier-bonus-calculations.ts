export function calculateBonusEntitlement(
  eligibleQuantity: number,
  targetQuantity: number,
  bonusQuantity: number,
): number {
  if (
    !Number.isFinite(eligibleQuantity) ||
    eligibleQuantity < 0 ||
    !Number.isFinite(targetQuantity) ||
    !Number.isInteger(targetQuantity) ||
    targetQuantity <= 0 ||
    !Number.isFinite(bonusQuantity) ||
    !Number.isInteger(bonusQuantity) ||
    bonusQuantity <= 0
  ) {
    throw new Error("Kuantitas target, eligible, dan bonus harus berupa bilangan bulat yang valid.");
  }

  return Math.floor(eligibleQuantity / targetQuantity + 1e-9) * bonusQuantity;
}

export function calculateEligiblePurchaseQuantityDus(
  eligibleSourceQuantitiesDus: number[],
  returnsOutsideEligibleSourcesDus: number,
): number {
  if (
    eligibleSourceQuantitiesDus.some(
      (quantity) => !Number.isFinite(quantity) || quantity < 0,
    ) ||
    !Number.isFinite(returnsOutsideEligibleSourcesDus) ||
    returnsOutsideEligibleSourcesDus < 0
  ) {
    throw new Error("Kuantitas dus eligible dan retur supplier harus valid.");
  }

  const eligibleQuantity =
    eligibleSourceQuantitiesDus.reduce((total, quantity) => total + quantity, 0) -
    returnsOutsideEligibleSourcesDus;
  return Math.max(0, Math.round(eligibleQuantity * 1_000_000) / 1_000_000);
}

export function convertBaseQuantityToDus(
  quantityBaseUom: number,
  dusConversionFactor: number,
): number {
  if (
    !Number.isFinite(quantityBaseUom) ||
    quantityBaseUom < 0 ||
    !Number.isInteger(dusConversionFactor) ||
    dusConversionFactor <= 0
  ) {
    throw new Error("Kuantitas base UOM dan faktor konversi DUS harus valid.");
  }

  return Math.round(
    (quantityBaseUom / dusConversionFactor + Number.EPSILON) * 1_000_000,
  ) / 1_000_000;
}

export function calculateEligiblePurchaseValue(
  eligibleSourceCosts: number[],
  returnsOutsideEligibleSourcesValue: number,
): number {
  if (
    eligibleSourceCosts.some(
      (cost) => !Number.isFinite(cost) || cost < 0,
    ) ||
    !Number.isFinite(returnsOutsideEligibleSourcesValue) ||
    returnsOutsideEligibleSourcesValue < 0
  ) {
    throw new Error("Nilai pembelian dan retur supplier harus valid.");
  }

  const purchaseValue =
    eligibleSourceCosts.reduce((total, cost) => total + cost, 0) -
    returnsOutsideEligibleSourcesValue;
  return Math.max(0, roundCurrency(purchaseValue));
}

export function calculateAllocatedBonusCost(
  eligiblePurchaseCost: number,
  bonusReferenceUnitCost: number,
  bonusQuantity: number,
): number {
  if (
    !Number.isFinite(eligiblePurchaseCost) ||
    eligiblePurchaseCost <= 0 ||
    !Number.isFinite(bonusReferenceUnitCost) ||
    bonusReferenceUnitCost <= 0 ||
    !Number.isFinite(bonusQuantity) ||
    bonusQuantity <= 0
  ) {
    throw new Error("Biaya eligible, biaya referensi, dan kuantitas bonus harus lebih dari nol.");
  }

  return calculateAllocatedBonusCostFromReferenceValue(
    eligiblePurchaseCost,
    bonusReferenceUnitCost * bonusQuantity,
  );
}

export function calculateAllocatedBonusCostFromReferenceValue(
  eligiblePurchaseCost: number,
  bonusReferenceValue: number,
): number {
  if (
    !Number.isFinite(eligiblePurchaseCost) ||
    eligiblePurchaseCost <= 0 ||
    !Number.isFinite(bonusReferenceValue) ||
    bonusReferenceValue <= 0
  ) {
    throw new Error("Biaya eligible dan nilai referensi bonus harus lebih dari nol.");
  }

  return roundCurrency(
    (eligiblePurchaseCost * bonusReferenceValue) /
      (eligiblePurchaseCost + bonusReferenceValue),
  );
}

export function calculateCumulativeAllocatedCost(
  totalAllocatedCost: number,
  receivedQuantity: number,
  entitlementQuantity: number,
): number {
  if (
    !Number.isFinite(totalAllocatedCost) ||
    totalAllocatedCost < 0 ||
    !Number.isInteger(receivedQuantity) ||
    receivedQuantity < 0 ||
    !Number.isInteger(entitlementQuantity) ||
    entitlementQuantity <= 0 ||
    receivedQuantity > entitlementQuantity
  ) {
    throw new Error("Data alokasi penerimaan bonus tidak valid.");
  }

  if (receivedQuantity === entitlementQuantity) {
    return roundCurrency(totalAllocatedCost);
  }

  return roundCurrency(
    (totalAllocatedCost * receivedQuantity) / entitlementQuantity,
  );
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
