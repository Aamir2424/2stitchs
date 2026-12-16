// calculatePrice() and formatPrice() (src/lib/pricing.ts) against the spec: base prices and swatch
// deltas (suit-website-mvp-spec.md section 4.1), the formula and worked examples (design.md section 2),
// and the waistcoat and pants rules.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fabricFamilies } from "@/src/config/fabrics.config";
import { calculatePrice, formatPrice, PricingError } from "@/src/lib/pricing";
import { completeSelections, example, pricingExamples } from "./helpers/fixtures";

/** Spec 4.1 base prices in AED. */
const basePrices: Record<string, number> = { wool: 799, linen: 999, cotton: 799, velvet: 899, tweed: 899, polyBlend: 699 };

/** Spec 4.1: the only swatches with a delta. Every other swatch is 0. */
const swatchDeltas: Record<string, number> = { "wool/navyPrinceOfWalesCheck": 99, "wool/navyPinstripe": 99 };

/** A 2-Piece, pants NO, Belt Loops, Without cuff, no monogram: only the fabric is priced. */
function fabricOnly(family: string, swatch: string) {
  return completeSelections({ fabric: { family, swatch } as never });
}

describe("worked examples (design.md section 2)", () => {
  for (const { id, selections, total } of pricingExamples) {
    test(`${id} totals AED ${total}`, () => {
      assert.equal(calculatePrice(selections), total);
    });
  }

  test("E9: 2-Piece with a waistcoat throws PricingError", () => {
    assert.throws(() => calculatePrice(completeSelections({ waistcoat: "singleBreasted" })), PricingError);
  });

  test("E10: 3-Piece with no waistcoat throws PricingError", () => {
    assert.throws(() => calculatePrice(completeSelections({ jacketStyle: "threePiece" })), PricingError);
  });
});

describe("fabric base prices and swatch deltas (spec 4.1)", () => {
  test("Tweed costs AED 899 for every Tweed swatch", () => {
    const tweed = fabricFamilies.find((f) => f.id === "tweed");
    assert.ok(tweed, "the Tweed family exists");
    assert.ok(tweed.swatches.length > 0);
    for (const swatch of tweed.swatches) {
      assert.equal(calculatePrice(fabricOnly("tweed", swatch.id)), 899, `tweed/${swatch.id}`);
    }
  });

  test("every family is in the spec and has its spec base price", () => {
    assert.deepEqual(fabricFamilies.map((f) => f.id).sort(), Object.keys(basePrices).sort());
    for (const family of fabricFamilies) assert.equal(family.basePrice, basePrices[family.id], family.id);
  });

  test("every swatch adds its spec delta: +99 for the two Wool swatches, 0 for the rest", () => {
    const seen: string[] = [];
    for (const family of fabricFamilies) {
      for (const swatch of family.swatches) {
        const key = `${family.id}/${swatch.id}`;
        const delta = swatchDeltas[key] ?? 0;
        assert.equal(calculatePrice(fabricOnly(family.id, swatch.id)), basePrices[family.id] + delta, key);
        if (delta) seen.push(key);
      }
    }
    assert.deepEqual(seen.sort(), Object.keys(swatchDeltas).sort(), "both +99 swatches exist");
  });

  test("an unknown family or swatch throws PricingError", () => {
    assert.throws(() => calculatePrice(fabricOnly("silk", "ivory")), PricingError);
    assert.throws(() => calculatePrice(fabricOnly("tweed", "ivory")), PricingError);
    assert.throws(() => calculatePrice(completeSelections({ fabric: undefined })), PricingError);
  });
});

describe("jacket style and waistcoat", () => {
  test("jacket style deltas: 0 / +199 / +99 / +299 / +299", () => {
    const styles = { twoPiece: 0, doubleBreasted: 99, safari: 299, tuxedo: 299 } as const;
    for (const [style, delta] of Object.entries(styles)) {
      assert.equal(calculatePrice(completeSelections({ jacketStyle: style as never })), 699 + delta, style);
    }
    assert.equal(calculatePrice(completeSelections({ jacketStyle: "threePiece", waistcoat: "singleBreasted" })), 699 + 199);
  });

  test("3-Piece prices its waistcoat: Single 0, Double-Breasted +29, U-Shaped 0", () => {
    const waistcoats = { singleBreasted: 0, doubleBreasted: 29, uShaped: 0 } as const;
    for (const [waistcoat, delta] of Object.entries(waistcoats)) {
      const selections = completeSelections({ jacketStyle: "threePiece", waistcoat: waistcoat as never });
      assert.equal(calculatePrice(selections), 699 + 199 + delta, waistcoat);
    }
  });

  test("a waistcoat with any style other than 3-Piece throws PricingError", () => {
    for (const style of ["twoPiece", "doubleBreasted", "safari", "tuxedo"] as const) {
      assert.throws(() => calculatePrice(completeSelections({ jacketStyle: style, waistcoat: "doubleBreasted" })), PricingError, style);
    }
  });

  test("a missing or unknown jacket style or waistcoat throws PricingError", () => {
    assert.throws(() => calculatePrice(completeSelections({ jacketStyle: undefined })), PricingError);
    assert.throws(() => calculatePrice(completeSelections({ jacketStyle: "kimono" as never })), PricingError);
    assert.throws(() => calculatePrice(completeSelections({ jacketStyle: "threePiece", waistcoat: "vest" as never })), PricingError);
  });
});

describe("pants fabric", () => {
  test("pants NO adds nothing and does not repeat the jacket swatch delta (E7)", () => {
    assert.equal(calculatePrice(example("E7").selections), 799 + 99);
  });

  test("pants YES adds only the pants swatch delta, never the pants family base (E3, E8)", () => {
    assert.equal(calculatePrice(example("E8").selections), 699);
    const yesPinstripe = completeSelections({ pantsFabricChoice: "yes", pantsFabric: { family: "wool", swatch: "navyPinstripe" } });
    assert.equal(calculatePrice(yesPinstripe), 699 + 99);
    const yesTweed = completeSelections({ pantsFabricChoice: "yes", pantsFabric: { family: "tweed", swatch: "camel" } });
    assert.equal(calculatePrice(yesTweed), 699);
  });

  test("pants YES without a pants fabric throws PricingError", () => {
    assert.throws(() => calculatePrice(completeSelections({ pantsFabricChoice: "yes" })), PricingError);
  });

  test("pants NO with a stale pants fabric throws PricingError", () => {
    const stale = completeSelections({ pantsFabricChoice: "no", pantsFabric: { family: "linen", swatch: "ivory" } });
    assert.throws(() => calculatePrice(stale), PricingError);
  });

  test("an unanswered pants question throws PricingError", () => {
    assert.throws(() => calculatePrice(completeSelections({ pantsFabricChoice: undefined })), PricingError);
  });

  test("an unknown pants swatch throws PricingError", () => {
    const unknown = completeSelections({ pantsFabricChoice: "yes", pantsFabric: { family: "linen", swatch: "navyPinstripe" } as never });
    assert.throws(() => calculatePrice(unknown), PricingError);
  });
});

describe("waistband, cuff and monogram", () => {
  test("Side Tabs +59, With cuff +10", () => {
    assert.equal(calculatePrice(completeSelections({ waistband: "sideTabs" })), 699 + 59);
    assert.equal(calculatePrice(completeSelections({ cuff: "with" })), 699 + 10);
  });

  test("a missing waistband or cuff throws PricingError", () => {
    assert.throws(() => calculatePrice(completeSelections({ waistband: undefined })), PricingError);
    assert.throws(() => calculatePrice(completeSelections({ cuff: undefined })), PricingError);
  });

  test("a monogram adds 39 only when it has letters", () => {
    assert.equal(calculatePrice(completeSelections({ monogramText: "AB", monogramStyle: "sans" })), 699 + 39);
    assert.equal(calculatePrice(completeSelections({ monogramText: "" })), 699);
  });

  test("steps without a price term don't change the total", () => {
    const other = completeSelections({
      jacketFit: "slim",
      lapelThickness: "wide",
      lapelStyle: "peak",
      backVent: "side",
      pantsFit: "slim",
      rise: "high",
      tailorNote: "A note",
    });
    assert.equal(calculatePrice(other), 699);
  });
});

describe("formatPrice", () => {
  test("currency, a space and two decimals, no thousands separator", () => {
    assert.equal(formatPrice(1267), "AED 1267.00");
    assert.equal(formatPrice(899), "AED 899.00");
    assert.equal(formatPrice(12345), "AED 12345.00");
  });
});
