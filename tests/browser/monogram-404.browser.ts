// The monogram style's selected state and the branded 404 page, at 1440px and on a phone (390px),
// in Chromium against the production build (temporary ORDERS_DIR).

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Page } from "playwright";
import { monogramStyles } from "@/src/config/steps.config";
import { notFoundPage } from "@/src/content/pages";
import { completeSelections, validCustomer } from "../helpers/fixtures";
import { startHarness, type Harness } from "./harness";
import { walk } from "./wizard";

let h: Harness;
let page: Page;
before(async () => {
  h = await startHarness();
  ({ page } = await h.newPage(1440));
});
after(async () => {
  await h?.stop();
});

/** Each style's box: the tick's opacity, the inset border width and the sample's colour. */
async function styleStates(page: Page) {
  return page.locator('main [role="radiogroup"] label').evaluateAll((labels) =>
    labels.map((label) => {
      const [box, sample] = label.querySelectorAll(":scope > span");
      const tick = box.querySelector("svg")!;
      const shadow = getComputedStyle(box).boxShadow;
      return {
        value: label.querySelector("input")!.value,
        checked: label.querySelector("input")!.checked,
        tickOpacity: Number(getComputedStyle(tick).opacity),
        border: Number(/inset/.test(shadow) ? shadow.match(/(\d+(?:\.\d+)?)px\s+inset|inset\s+0px\s+0px\s+0px\s+(\d+(?:\.\d+)?)px/)?.slice(1).find(Boolean) : 0),
        sampleColor: getComputedStyle(sample).color,
      };
    }),
  );
}

describe("monogram style: selected state", () => {
  before(async () => {
    await walk(page, completeSelections({ monogramText: "AB", monogramStyle: "serif" }), validCustomer, "monogram");
    await page.locator("main input[type=text]").fill("AB");
  });

  for (const width of [1440, 390]) {
    test(`at ${width}px, only the chosen style shows a tick, a thicker burgundy border and a burgundy sample`, async () => {
      await page.setViewportSize({ width, height: 900 });
      const before = await styleStates(page);
      assert.ok(before.every((s) => !s.checked || s.value === "serif"));
      for (const style of monogramStyles) {
        await page.locator(`main label:has(> input[value="${style.id}"])`).click();
        const states = await styleStates(page);
        for (const s of states) {
          const chosen = s.value === style.id;
          assert.equal(s.checked, chosen, `${s.value} checked after choosing ${style.id}`);
          assert.equal(s.tickOpacity, chosen ? 1 : 0, `${s.value} tick after choosing ${style.id}`);
          assert.equal(s.border, chosen ? 3 : 1.5, `${s.value} border after choosing ${style.id}`);
          assert.equal(s.sampleColor, chosen ? "rgb(97, 25, 33)" : "rgb(0, 0, 0)", `${s.value} sample colour after choosing ${style.id}`);
        }
      }
    });
  }

  test("the choice is still announced as a radio button (the tick is decoration)", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('main label:has(> input[value="script"])').click();
    assert.equal(await page.getByRole("radio", { name: "SCRIPT STYLE" }).isChecked(), true);
    assert.equal(await page.getByRole("radio", { checked: true }).count(), 1);
    // Every tick is inside the aria-hidden box, so screen readers hear only the radio's state.
    assert.equal(await page.locator('main [role="radiogroup"] [aria-hidden] > svg').count(), monogramStyles.length);
  });
});

describe("404 page", () => {
  for (const [path, kind] of [
    ["/no-such-page", "an address no route serves"],
    ["/order/00000000-0000-4000-8000-000000000000/confirmation", "an unknown order reference"],
  ] as const) {
    for (const width of [1440, 390]) {
      test(`${kind} at ${width}px: real 404, branded page, link home`, async () => {
        await page.setViewportSize({ width, height: 900 });
        const response = await page.goto(path);
        assert.equal(response?.status(), 404);
        assert.equal(await page.title(), "Page not found | 2Stitchs");
        const title = page.locator("main h1:visible");
        assert.equal((await title.textContent())?.trim(), notFoundPage.title);
        assert.equal(await title.evaluate((el) => getComputedStyle(el).color), "rgb(102, 20, 20)", "maroon title");
        assert.equal(await page.locator(".next-error-h1").count(), 0, "not Next's built-in page");
        assert.ok(await page.getByText(notFoundPage.message, { exact: true }).isVisible());
        // The site header is there, so the menu and links still work.
        assert.ok(await page.locator("header").isVisible());
        const home = page.getByRole("link", { name: notFoundPage.homeLabel, exact: true });
        await home.click();
        await page.waitForURL((url) => url.pathname === "/");
      });
    }
  }
});
