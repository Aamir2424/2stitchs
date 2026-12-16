// Complete wizard selections and customer details for the tests. The examples are the hand-computed
// ones in .kiro/specs/wizard-flow-pricing-orders/design.md section 2 ("Worked examples"); the expected
// totals are written out here rather than read from config, so a config change shows up as a failure.
// All customer details are invented.

import type { WizardSelections } from "@/src/components/wizard/WizardContext";

/** All 15 measurements (measurements.config.ts), valid for their field formats. */
export const measurements = {
  height: 70,
  weight: 78.5,
  age: 34,
  shoulderWidth: 18.25,
  sleeveLength: 25,
  stomach: 36,
  legLength: 41,
  pantsWaist: 33,
  hips: 39,
  thigh: 23,
  neck: 15.5,
  bodyLength: 30,
  bicep: 13,
  rise: 11,
  wrist: 7,
} as const;

/** Steps with no price term, set to their first option. */
const unpriced = {
  jacketFit: "regular",
  lapelThickness: "medium",
  lapelStyle: "notch",
  backVent: "center",
  pantsFit: "regular",
  rise: "mid",
} as const;

/** A complete order: E1's price-relevant choices plus everything else the wizard requires. */
export function completeSelections(overrides: Partial<WizardSelections> = {}): WizardSelections {
  return {
    fabric: { family: "polyBlend", swatch: "midnightNavy" },
    jacketStyle: "twoPiece",
    ...unpriced,
    pantsFabricChoice: "no",
    waistband: "beltLoops",
    cuff: "without",
    measurements: { ...measurements },
    ...overrides,
  } as WizardSelections;
}

export type PricingExample = { id: string; selections: WizardSelections; total: number };

/** design.md section 2, E1 to E8. */
export const pricingExamples: PricingExample[] = [
  { id: "E1", total: 699, selections: completeSelections() },
  {
    id: "E2",
    total: 957,
    selections: completeSelections({ fabric: { family: "wool", swatch: "navyPinstripe" }, waistband: "sideTabs" }),
  },
  {
    id: "E3",
    total: 1397,
    selections: completeSelections({
      fabric: { family: "linen", swatch: "ivory" },
      jacketStyle: "tuxedo",
      pantsFabricChoice: "yes",
      pantsFabric: { family: "wool", swatch: "navyPinstripe" },
    }),
  },
  { id: "E4", total: 738, selections: completeSelections({ monogramText: "AB", monogramStyle: "serif" }) },
  {
    id: "E5",
    total: 1267,
    selections: completeSelections({
      fabric: { family: "velvet", swatch: "deepBurgundy" },
      jacketStyle: "safari",
      pantsFabricChoice: "yes",
      pantsFabric: { family: "polyBlend", swatch: "midnightNavy" },
      waistband: "sideTabs",
      cuff: "with",
    }),
  },
  {
    id: "E6",
    total: 1234,
    selections: completeSelections({
      fabric: { family: "wool", swatch: "navyPrinceOfWalesCheck" },
      jacketStyle: "threePiece",
      waistcoat: "doubleBreasted",
      waistband: "sideTabs",
      cuff: "with",
      monogramText: "AB",
      monogramStyle: "script",
    }),
  },
  { id: "E7", total: 898, selections: completeSelections({ fabric: { family: "wool", swatch: "navyPinstripe" } }) },
  {
    id: "E8",
    total: 699,
    selections: completeSelections({ pantsFabricChoice: "yes", pantsFabric: { family: "linen", swatch: "ivory" } }),
  },
];

export function example(id: string): PricingExample {
  const found = pricingExamples.find((e) => e.id === id);
  if (!found) throw new Error(`No pricing example ${id}`);
  return found;
}

/** Invented details that pass validation, with the spacing and capitals the server normalises. */
export const validCustomer = { name: "  Test Customer  ", email: "  Test.Customer@Example.COM ", phone: " +971 50 000 0000 " };

/** validCustomer as the server stores it. */
export const storedCustomer = { name: "Test Customer", email: "test.customer@example.com", phone: "+971 50 000 0000" };

/** Deep copy, so a test can change an input without affecting the others. */
export function clone<T>(value: T): T {
  return structuredClone(value);
}
