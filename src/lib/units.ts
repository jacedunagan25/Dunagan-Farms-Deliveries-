export type SaleUnit = "lb" | "each";

export function normalizeUnit(unit: string | null | undefined): SaleUnit {
  return unit === "each" ? "each" : "lb";
}

export function formatUnitPrice(cents: number, unit?: string | null): string {
  const money = (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return normalizeUnit(unit) === "each" ? `${money} each` : `${money}/lb`;
}

export function formatQuantity(quantity: number, unit?: string | null): string {
  if (normalizeUnit(unit) === "each") {
    return `${quantity} ${quantity === 1 ? "bundle" : "bundles"}`;
  }
  return `${quantity} lb`;
}

export function quantityNoun(unit?: string | null): string {
  return normalizeUnit(unit) === "each" ? "bundles" : "pounds";
}
