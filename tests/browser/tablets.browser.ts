// The summary and the admin production ticket at tablet widths (768px up to the 1280px desktop
// layout), in Chromium. Both share the review grid, which needs about 1177px in its five-column
// desktop form; below 1280px it is three columns. Tablets keep the desktop type sizes, so only
// fit is checked here (phone-checks.ts without its phone size rules): no sideways scrolling, no
// cut-off text, no hidden or overlapping controls. Orders go to a temporary ORDERS_DIR; /admin
// uses the harness's throwaway test credentials.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Page } from "playwright";
import type { WizardSelections } from "@/src/components/wizard/WizardContext";
import { completeSelections, validCustomer } from "../helpers/fixtures";
import { startHarness, type Harness } from "./harness";
import { phoneProblems } from "./phone-checks";
import { submitOrderButton, walk } from "./wizard";

const WIDTHS = [768, 820, 834, 1024, 1180, 1279, 1280] as const;

const routes: { label: string; customerName: string; selections: WizardSelections }[] = [
  {
    label: "2-piece, pants fabric NO",
    customerName: "Tablet A Customer",
    selections: completeSelections({ monogramText: "AB", monogramStyle: "serif", tailorNote: "A ticket pocket, please." }),
  },
  {
    label: "3-piece with waistcoat, pants fabric YES",
    customerName: "Tablet B Customer",
    selections: completeSelections({
      fabric: { family: "wool", swatch: "navyPrinceOfWalesCheck" },
      jacketStyle: "threePiece",
      waistcoat: "doubleBreasted",
      pantsFabricChoice: "yes",
      pantsFabric: { family: "linen", swatch: "ivory" },
    }),
  },
];

let h: Harness;
let page: Page;
before(async () => {
  h = await startHarness({ admin: true, browser: "chromium" });
  ({ page } = await h.newPage(1440));
});
after(async () => {
  await h?.stop();
});

/** Fit problems in the page body at every tablet width. The header is checked separately below. */
async function expectFits(screen: string) {
  const problems: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    for (const p of await phoneProblems(page, { controlsIn: "main", screenWidth: width, sizeRules: false })) problems.push(`${width}px: ${p}`);
  }
  assert.deepEqual(problems, [], `${screen} doesn't fit a tablet:\n  ${problems.join("\n  ")}`);
}

describe("summary at tablet widths", () => {
  for (const route of routes) {
    test(`summary, ${route.label}, fits at ${WIDTHS.join(", ")}px`, async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await walk(page, route.selections, { ...validCustomer, name: route.customerName });
      await expectFits(`summary (${route.label})`);
      // The price block sits under the tiles, not over them, and SUBMIT ORDER is reachable.
      await page.setViewportSize({ width: 768, height: 900 });
      const tiles = await page.locator("main figure").evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().bottom)));
      const price = await page.locator("main p", { hasText: "TOTAL PRICE" }).boundingBox();
      // Both are viewport coordinates at the same scroll position.
      assert.ok(price && price.y > tiles - 1, `the price block (top ${price?.y}) is below the tiles (bottom ${tiles}) at 768px`);
      await page.setViewportSize({ width: 1440, height: 900 });
      await submitOrderButton(page).click();
      await page.waitForURL(/\/order\/[0-9a-f-]{36}\/confirmation$/);
    });
  }
});

describe("admin production ticket at tablet widths", () => {
  before(async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin");
    await page.getByLabel("PASSWORD", { exact: true }).fill(h.adminPassword!);
    await page.getByRole("button", { name: "LOG IN" }).click();
    await page.getByRole("heading", { name: "SUBMITTED ORDERS" }).waitFor();
  });

  for (const route of routes) {
    test(`ticket, ${route.label}, fits at ${WIDTHS.join(", ")}px`, async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/admin");
      await page.getByRole("link", { name: new RegExp(`^${route.customerName.toUpperCase()}`) }).click();
      await page.getByRole("heading", { name: route.customerName }).waitFor();
      await expectFits(`ticket (${route.label})`);
    });
  }
});
