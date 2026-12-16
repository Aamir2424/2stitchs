// Drives the /design wizard through its real controls, one step at a time, for a given set of
// selections. The step order and titles come from the app's own config, so each step is checked
// against the title the customer should see before anything is chosen on it.

import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import type { WizardSelections } from "@/src/components/wizard/WizardContext";
import { fabricFamilies, fabricLayout } from "@/src/config/fabrics.config";
import { findMeasurementStep, fieldsOf, measurementTitle } from "@/src/config/measurements.config";
import {
  choiceSteps,
  customerDetailsStep,
  monogramStep,
  optionSteps,
  tailorNoteStep,
  type WizardStepId,
} from "@/src/config/steps.config";
import { summaryCopy } from "@/src/config/summary.config";
import type { CustomerDraft } from "@/src/lib/customer";
import { activeSteps } from "@/src/lib/selections";

export function titleOf(step: WizardStepId): string {
  if (step === "fabric" || step === "pantsFabric") return fabricLayout.title;
  if (step in optionSteps) return optionSteps[step as keyof typeof optionSteps].title;
  if (step in choiceSteps) return choiceSteps[step as keyof typeof choiceSteps].title;
  if (step === "monogram") return monogramStep.title;
  if (step === "tailorNote") return tailorNoteStep.title;
  if (step === "customerDetails") return customerDetailsStep.title;
  if (step === "summary") return summaryCopy.title;
  if (findMeasurementStep(step)) return measurementTitle;
  throw new Error(`No title for step ${step}`);
}

/** The visible page title. (After a client-side navigation Next keeps the previous page mounted but hidden.) */
export const heading = (page: Page) => page.locator("main h1:visible");
export const nextButton = (page: Page) => page.getByRole("button", { name: "NEXT", exact: true });
export const backButton = (page: Page) => page.getByRole("button", { name: "BACK", exact: true });
export const submitOrderButton = (page: Page) => page.getByRole("button", { name: summaryCopy.submitOrder, exact: true });

/** The details step's input for a field, by its visible label. */
export function detailsInput(page: Page, field: keyof CustomerDraft): Locator {
  const label = customerDetailsStep.fields.find((f) => f.id === field)!.label;
  return page.getByLabel(label, { exact: true });
}

/** Clicks a control that replaces the step, then waits until the old step has gone. */
export async function advance(page: Page, control: Locator): Promise<void> {
  const old = await heading(page).elementHandle();
  await control.click();
  if (old) await page.waitForFunction((el) => !el.isConnected, old);
}

/** Checks the current step's title, then makes the choices for it. Doesn't leave the step. */
export async function fillStep(page: Page, step: WizardStepId, selections: WizardSelections, customer?: CustomerDraft): Promise<void> {
  await assertTitle(page, step);

  if (step === "fabric" || step === "pantsFabric") {
    const choice = selections[step];
    assert.ok(choice?.swatch, `${step} needs a fabric`);
    const family = fabricFamilies.find((f) => f.id === choice.family)!;
    await page.getByRole("button", { name: new RegExp(`^${escape(family.name)},`) }).click();
    await page.getByRole("radiogroup", { name: `${family.name} swatches` }).locator(`label:has(> input[value="${choice.swatch}"])`).click();
    return;
  }
  if (step in optionSteps || step in choiceSteps) {
    const id = selections[step as keyof typeof optionSteps];
    assert.ok(id, `${step} needs a choice`);
    await page.locator(`main label:has(> input[type="radio"][value="${id}"])`).click();
    return;
  }
  if (step === "monogram") {
    if (!selections.monogramText) return;
    await page.locator('main input[type="text"]').fill(selections.monogramText);
    await page.locator(`main label:has(> input[type="radio"][value="${selections.monogramStyle}"])`).click();
    return;
  }
  if (step === "tailorNote") {
    if (selections.tailorNote) await page.locator("main textarea").fill(selections.tailorNote);
    return;
  }
  if (step === "customerDetails") {
    assert.ok(customer, "the details step needs customer details");
    for (const field of ["name", "email", "phone"] as const) await detailsInput(page, field).fill(customer[field]);
    return;
  }
  const measurement = findMeasurementStep(step);
  if (measurement) {
    const inputs = page.locator('main form input[type="text"]');
    const fields = fieldsOf(measurement);
    assert.equal(await inputs.count(), fields.length, `${step} inputs`);
    for (const [i, field] of fields.entries()) {
      const value = selections.measurements?.[field];
      assert.ok(value !== undefined, `${field} needs a value`);
      await inputs.nth(i).fill(String(value));
    }
    await page.getByRole("button", { name: "SAVE", exact: true }).click();
    return;
  }
  if (step !== "summary") throw new Error(`Don't know how to fill ${step}`);
}

/** Leaves the current step forwards: NEXT, or SUBMIT on the tailor-note step. */
export async function goNext(page: Page, step: WizardStepId): Promise<void> {
  const control = step === "tailorNote"
    ? page.getByRole("button", { name: tailorNoteStep.submitLabel, exact: true })
    : nextButton(page);
  await advance(page, control);
}

export async function assertTitle(page: Page, step: WizardStepId): Promise<void> {
  assert.equal((await heading(page).textContent())?.trim(), titleOf(step), `title of ${step}`);
}

/**
 * Opens /design and walks every shown step up to `until` (default: the summary), making the given
 * choices. With `from`, it continues from that step on the current page instead of opening
 * /design. Returns the steps it passed through, including the one it stopped on.
 */
export async function walk(
  page: Page,
  selections: WizardSelections,
  customer: CustomerDraft,
  until: WizardStepId = "summary",
  options: { from?: WizardStepId } = {},
): Promise<WizardStepId[]> {
  if (!options.from) await page.goto("/design");
  const steps = activeSteps(selections);
  const start = options.from ? steps.indexOf(options.from) : 0;
  const stop = steps.indexOf(until);
  assert.ok(start >= 0 && stop >= start, `${options.from ?? "fabric"} to ${until} is not a shown range for these selections`);
  for (const step of steps.slice(start, stop)) {
    await fillStep(page, step, selections, customer);
    await goNext(page, step);
  }
  await assertTitle(page, until);
  return steps.slice(start, stop + 1);
}

/** The text of the summary's TOTAL PRICE pill. */
export async function summaryTotal(page: Page): Promise<string> {
  const pill = page.locator("main p", { hasText: summaryCopy.totalPrice }).locator("xpath=following-sibling::div[1]/span[1]");
  return ((await pill.textContent()) ?? "").trim();
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
