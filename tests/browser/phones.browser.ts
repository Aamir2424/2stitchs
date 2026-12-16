// Every page and wizard step on a phone: 360, 390 and 430px wide, in Chromium (touch, mobile
// viewport) and in WebKit with an iPhone 13 profile. Each screen must pass phone-checks.ts: no
// sideways scrolling, no cut-off text, no hidden or overlapping controls, field text at least 16px
// (and the other phone rules listed there).
//
// Both wizard routes are walked through their real controls: route A (2-piece, pants fabric NO,
// monogram and a note) and route B (3-piece with waistcoat, pants fabric YES). Both orders are
// submitted to a temporary ORDERS_DIR, then shown in /admin, logged in with the harness's
// throwaway test credentials.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { devices, type BrowserContextOptions, type Page } from "playwright";
import type { WizardSelections } from "@/src/components/wizard/WizardContext";
import { fabricFamilies } from "@/src/config/fabrics.config";
import { customerDetailsStep, type WizardStepId } from "@/src/config/steps.config";
import { activeSteps } from "@/src/lib/selections";
import { completeSelections, validCustomer } from "../helpers/fixtures";
import { startHarness, type Harness } from "./harness";
import { problemsAtWidths, type PhoneCheckOptions } from "./phone-checks";
import { assertTitle, detailsInput, fillStep, goNext, submitOrderButton } from "./wizard";

const WIDTHS = [360, 390, 430] as const;

const ENGINES: { label: string; browser: "chromium" | "webkit"; context: BrowserContextOptions }[] = [
  { label: "Chromium, touch", browser: "chromium", context: { isMobile: true, hasTouch: true, deviceScaleFactor: 2, viewport: { width: 390, height: 844 } } },
  { label: "WebKit, iPhone 13", browser: "webkit", context: { ...devices["iPhone 13"] } },
];

const routes: { id: string; label: string; selections: WizardSelections; customerName: string }[] = [
  {
    id: "A",
    label: "route A: 2-piece, pants fabric NO",
    customerName: "Route A Customer",
    selections: completeSelections({
      jacketStyle: "twoPiece",
      pantsFabricChoice: "no",
      monogramText: "MONOGRAMXY",
      monogramStyle: "serif",
      tailorNote: "Slightly longer sleeves, please. A ticket pocket on the right.",
    }),
  },
  {
    id: "B",
    label: "route B: 3-piece, pants fabric YES",
    customerName: "Route B Customer",
    selections: completeSelections({
      fabric: { family: "wool", swatch: "navyPrinceOfWalesCheck" },
      jacketStyle: "threePiece",
      waistcoat: "doubleBreasted",
      pantsFabricChoice: "yes",
      pantsFabric: { family: "linen", swatch: "ivory" },
      waistband: "sideTabs",
      cuff: "with",
    }),
  },
];

async function expectFits(page: Page, screen: string, options?: PhoneCheckOptions) {
  const problems = await problemsAtWidths(page, WIDTHS, options);
  assert.deepEqual(problems, [], `${screen} doesn't fit a phone:\n  ${problems.join("\n  ")}`);
}

for (const engine of ENGINES) {
  describe(`phones (${engine.label})`, () => {
    let h: Harness;
    let page: Page;
    before(async () => {
      h = await startHarness({ admin: true, browser: engine.browser });
      ({ page } = await h.newPage(390, engine.context));
    });
    after(async () => {
      await h?.stop();
    });

    describe("pages", () => {
      for (const [path, screen] of [
        ["/", "home"],
        ["/our-story", "Our Story"],
        ["/how-it-works", "How It Works"],
        ["/no-such-page", "not-found page"],
        ["/order/00000000-0000-4000-8000-000000000000/confirmation", "unknown order (not found)"],
      ] as const) {
        test(`${screen} fits at ${WIDTHS.join(", ")}px`, async () => {
          await page.goto(path);
          await expectFits(page, screen);
        });
      }

      test("the checks catch each kind of problem (planted on a page)", async () => {
        await page.setViewportSize({ width: 390, height: page.viewportSize()!.height });
        await page.goto("/how-it-works");
        // After hydration, so React doesn't replace what is planted.
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(300);
        await page.evaluate(() => {
          const main = document.querySelector("main")!;
          main.insertAdjacentHTML(
            "beforeend",
            `<div style="width:600px;height:10px"></div>
             <div style="width:40px;overflow:hidden;white-space:nowrap;font-size:16px">TEXT THAT IS CUT OFF</div>
             <p style="font-size:9px">tiny text</p>
             <input type="text" style="font-size:12px;height:48px" aria-label="small field">
             <button style="height:30px">SHORT</button>`,
          );
          // A button laid over GET STARTED.
          const cta = [...document.querySelectorAll("main a")].find((a) => a.textContent === "GET STARTED")!;
          // main is positioned, so the cover is placed relative to it.
          const r = cta.getBoundingClientRect();
          const m = main.getBoundingClientRect();
          main.insertAdjacentHTML(
            "beforeend",
            `<button style="position:absolute;left:${r.left - m.left + 20}px;top:${r.top - m.top}px;width:${r.width - 40}px;height:${r.height}px;z-index:5">COVER</button>`,
          );
        });
        const problems = (await problemsAtWidths(page, [390])).join("\n");
        for (const kind of [
          "scrolls sideways",
          "outside the window",
          "text cut off",
          "text under 12px",
          "field text under 16px",
          "buttons or fields under 48px high",
          "controls overlap",
          "controls hidden under something",
        ]) {
          assert.ok(problems.includes(kind), `expected "${kind}" in:\n${problems}`);
        }
      });

      test("the open menu fits", async () => {
        await page.goto("/");
        await page.getByRole("button", { name: "Menu" }).tap();
        await page.waitForTimeout(250);
        // The menu lies over the page, so only its own controls are checked.
        await expectFits(page, "open menu", { controlsIn: "header" });
        await page.keyboard.press("Escape");
      });
    });

    for (const route of routes) {
      describe(route.label, () => {
        const customer = { ...validCustomer, name: route.customerName };
        const steps = activeSteps(route.selections);
        before(async () => {
          await page.goto("/design");
        });

        for (const step of steps) {
          test(`${step} fits`, async () => {
            await assertTitle(page, step);
            await checkStep(page, step, route.selections, customer);
          });
        }

        test("order confirmation fits", async () => {
          await page.waitForURL(/\/order\/[0-9a-f-]{36}\/confirmation$/);
          await expectFits(page, "order confirmation");
        });
      });
    }

    describe("admin", () => {
      test("login fits", async () => {
        await page.goto("/admin");
        await expectFits(page, "admin login");
      });

      test("order list fits", async () => {
        await page.getByLabel("PASSWORD", { exact: true }).fill(h.adminPassword!);
        await page.getByRole("button", { name: "LOG IN" }).tap();
        await page.getByRole("heading", { name: "SUBMITTED ORDERS" }).waitFor();
        await expectFits(page, "admin order list");
      });

      for (const route of routes) {
        test(`production ticket, ${route.label}, fits`, async () => {
          await page.goto("/admin");
          await page.getByRole("link", { name: new RegExp(`^${route.customerName.toUpperCase()}`) }).tap();
          await page.getByRole("heading", { name: route.customerName }).waitFor();
          await expectFits(page, `ticket ${route.id}`);
        });
      }
    });
  });
}

/**
 * Checks one wizard step, then makes its choices and leaves it, so the next test starts on the
 * next step. The checks run on the filled step (selection outlines, typed text, SAVE state);
 * the fabric picker is checked on both of its panels, the details step with its messages showing.
 * The summary submits the order.
 */
async function checkStep(page: Page, step: WizardStepId, selections: WizardSelections, customer: typeof validCustomer) {
  const failures: string[] = [];
  const check = async (screen: string, options?: PhoneCheckOptions) => {
    try {
      await expectFits(page, screen, options);
    } catch (error) {
      failures.push((error as Error).message);
    }
  };

  if (step === "fabric" || step === "pantsFabric") {
    await check(`${step}: families`);
    const choice = selections[step]!;
    const family = fabricFamilies.find((f) => f.id === choice.family)!;
    await page.getByRole("button", { name: new RegExp(`^${family.name},`) }).tap();
    await page.waitForTimeout(350);
    await page.getByRole("radiogroup", { name: `${family.name} swatches` }).locator(`label:has(> input[value="${choice.swatch}"])`).tap();
    await check(`${step}: swatches`);
  } else if (step === "customerDetails") {
    // Leave every field empty once, so all three messages show (the longest wraps on a phone).
    for (const field of customerDetailsStep.fields) {
      await detailsInput(page, field.id).focus();
      await detailsInput(page, field.id).blur();
    }
    await page.getByText(customerDetailsStep.errors.phone).waitFor();
    await check("customer details with messages");
    await fillStep(page, step, selections, customer);
    await check("customer details, filled");
  } else if (step === "summary") {
    await check("summary");
  } else {
    await fillStep(page, step, selections, customer);
    await check(step);
  }

  if (step === "summary") await submitOrderButton(page).tap();
  else await goNext(page, step);
  assert.deepEqual(failures, [], failures.join("\n"));
}
