import type { Supply } from "./panel";

export function supplyDisplayLabel(supply: Supply): string {
  return supply === "mono" ? "Μονοφασική 1Φ 230V" : "Τριφασική 3Φ 400/230V";
}

export function conductLabelSafe(supply: Supply): string {
  return supply === "mono" ? "L + N + PE" : "L1 + L2 + L3 + N + PE";
}
