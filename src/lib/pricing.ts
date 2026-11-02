// The one pricing function (suit-website-mvp-spec.md section 7), used by the summary (client) and
// by order submission (server). Plain TypeScript with no React, I/O or environment access.
// Every amount comes from config: fabrics.config.ts and steps.config.ts. Nothing else may sum prices.

import type { FabricSelection, WizardSelections } from "@/src/components/wizard/WizardContext";
import { fabricFamilies, type Swatch } from "@/src/config/fabrics.config";
import { monogramStep, optionSteps, priceCurrency, type OptionStepId } from "@/src/config/steps.config";

/** A price-relevant choice is missing, unknown or inconsistent. No partial total is returned. */
export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

/**
 * Total in AED, VAT excluded:
 *
 *   jacket fabric family base price
 *   + jacket swatch delta
 *   + jacket style delta
 *   + waistcoat delta (only with 3-Piece, where it is required)
 *   + pants swatch delta (only after YES; the pants family adds no base price)
 *   + waistband delta
 *   + cuff delta
 *   + monogram delta (only when the monogram text is not empty)
 *
 * Steps without a term in the formula (fits, lapels, vent, rise, note, measurements) are not read.
 * Throws PricingError if a price-relevant choice is missing or unknown.
 */
export function calculatePrice(selections: WizardSelections): number {
  const jacket = findFabric(selections.fabric, "jacket fabric");
  let total = jacket.basePrice + jacket.swatch.priceDelta;

  total += optionDelta("jacketStyle", selections.jacketStyle);

  if (selections.jacketStyle === "threePiece") {
    total += optionDelta("waistcoat", selections.waistcoat);
  } else if (selections.waistcoat !== undefined) {
    throw new PricingError("A waistcoat is only priced with the 3-Piece suit.");
  }

  if (selections.pantsFabricChoice === "yes") {
    total += findFabric(selections.pantsFabric, "pants fabric").swatch.priceDelta;
  } else if (selections.pantsFabricChoice === "no") {
    if (selections.pantsFabric !== undefined) throw new PricingError("A pants fabric is only priced after YES.");
  } else {
    throw new PricingError("The pants-fabric question is not answered.");
  }

  total += optionDelta("waistband", selections.waistband);
  total += optionDelta("cuff", selections.cuff);

  if (selections.monogramText) total += monogramStep.priceDelta;

  return total;
}

/** "AED 1267.00": currency, a space and two decimals, no thousands separator (screen 26). */
export function formatPrice(amount: number): string {
  return `${priceCurrency} ${amount.toFixed(2)}`;
}

function findFabric(selection: FabricSelection | undefined, what: string): { basePrice: number; swatch: Swatch } {
  const family = fabricFamilies.find((f) => f.id === selection?.family);
  const swatch = (family?.swatches as readonly Swatch[] | undefined)?.find((s) => s.id === selection?.swatch);
  if (!family || !swatch) throw new PricingError(`The ${what} is missing or unknown.`);
  return { basePrice: family.basePrice, swatch };
}

function optionDelta(step: OptionStepId, optionId: string | undefined): number {
  const option = (optionSteps[step].options as readonly { id: string; priceDelta: number }[]).find((o) => o.id === optionId);
  if (!option) throw new PricingError(`The ${step} choice is missing or unknown.`);
  return option.priceDelta;
}
