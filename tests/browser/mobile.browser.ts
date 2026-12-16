// Mobile layout (below 768px) of the header, the home page and the fabric step: no horizontal
// scrolling at 360, 390 and 430px, a 72px header with an accessible menu, the mobile type sizes,
// 16px margins, full-width 48px buttons, the two-column fabric families sliding to a 2 x 5 swatch
// grid, everything by tap, and short transitions that respect reduced motion. Production build.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { BrowserContext, Locator, Page } from "playwright";
import { fabricFamilies, fabricLayout } from "@/src/config/fabrics.config";
import { designCta, mainNav } from "@/src/config/site";
import { homeHero, styleSectionTitle } from "@/src/content/pages";
import { startHarness, type Harness } from "./harness";
import { backButton, heading, nextButton } from "./wizard";

const PHONE = { hasTouch: true, isMobile: true };

let h: Harness;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.stop();
});

async function phone(width = 390, options = {}): Promise<{ context: BrowserContext; page: Page }> {
  return h.newPage(width, { ...PHONE, ...options });
}

type Style = { fontSize: number; letterSpacing: number; width: number; height: number; x: number };

async function styleOf(locator: Locator): Promise<Style> {
  return locator.evaluate((el) => {
    const s = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const size = parseFloat(s.fontSize);
    return { fontSize: size, letterSpacing: parseFloat(s.letterSpacing) / size, width: box.width, height: box.height, x: box.x };
  });
}

async function assertNoHorizontalScroll(page: Page, what: string) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(scrollWidth <= clientWidth, `${what}: ${scrollWidth}px wide in a ${clientWidth}px window`);
}

/** Every visible piece of text on the page is at least 12px. */
async function assertSmallestText(page: Page, what: string) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
      .filter((el) => !el.closest(".sr-only, script, style, [inert]") && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((el) => ({ text: (el.textContent ?? "").trim().slice(0, 30), size: parseFloat(getComputedStyle(el).fontSize) }))
      .filter((t) => t.size < 12),
  );
  assert.deepEqual(small, [], `${what}: text under 12px`);
}

function menuButton(page: Page) {
  return page.getByRole("button", { name: "Menu", exact: true });
}

/** A family tile (in the families list, so the swatch panel's back control never matches). */
function familyButton(page: Page, name: string) {
  return page.locator('ul[aria-label="Fabric families"]').getByRole("button", { name: new RegExp(`^${name},`) });
}

describe("no horizontal scrolling", () => {
  for (const width of [360, 390, 430]) {
    test(`${width}px: home, fabric families and swatches fit the window`, async () => {
      const { context, page } = await phone(width);
      await page.goto("/");
      await assertNoHorizontalScroll(page, `home at ${width}px`);
      await page.goto("/design");
      await assertNoHorizontalScroll(page, `fabric families at ${width}px`);
      await familyButton(page, "Polyester Blend").tap();
      await page.getByRole("radiogroup", { name: "Polyester Blend swatches" }).waitFor();
      await assertNoHorizontalScroll(page, `fabric swatches at ${width}px`);
      await context.close();
    });
  }
});

describe("header", () => {
  test("is about 72px high, with the logo and a menu button; the desktop nav is hidden", async () => {
    const { context, page } = await phone();
    await page.goto("/");
    const header = (await page.locator("header").boundingBox())!;
    assert.ok(header.height >= 68 && header.height <= 76, `header ${header.height}px`);
    assert.ok(await page.locator("header").getByRole("link", { name: "2Stitchs" }).isVisible(), "logo");
    const button = menuButton(page);
    assert.ok(await button.isVisible());
    const box = (await button.boundingBox())!;
    assert.ok(box.width >= 48 && box.height >= 48, "48px tap target");
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    assert.equal(await page.getByRole("link", { name: mainNav[1].label, exact: true }).count(), 0, "menu links hidden while closed");
    await context.close();
  });

  test("the menu opens by tap, shows every link at 48px, closes with Escape and returns focus", async () => {
    const { context, page } = await phone();
    await page.goto("/");
    await menuButton(page).tap();
    assert.equal(await menuButton(page).getAttribute("aria-expanded"), "true");
    const panel = page.locator(`[id="${await menuButton(page).getAttribute("aria-controls")}"]`);
    for (const label of [...mainNav.map((n) => n.label), designCta.label]) {
      const link = panel.getByRole("link", { name: label, exact: true });
      await link.waitFor();
      const s = await styleOf(link);
      assert.ok(s.height >= 48, `${label} is ${s.height}px high`);
      assert.equal(s.fontSize, 14, `${label} font size`);
    }
    await assertSmallestText(page, "open menu");
    await page.keyboard.press("Escape");
    assert.equal(await menuButton(page).getAttribute("aria-expanded"), "false");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Menu", "focus is back on the button");
    await context.close();
  });

  test("following a menu link navigates and closes the menu", async () => {
    const { context, page } = await phone();
    await page.goto("/");
    await menuButton(page).tap();
    await page.getByRole("link", { name: designCta.label, exact: true }).tap();
    await page.waitForURL(/\/design$/);
    assert.equal((await heading(page).textContent())?.trim(), fabricLayout.title);
    assert.equal(await menuButton(page).getAttribute("aria-expanded"), "false");
    await context.close();
  });

  test("at 1440px the menu button is hidden and the desktop nav is shown", async () => {
    const { context, page } = await h.newPage(1440);
    await page.goto("/");
    assert.equal(await menuButton(page).isVisible(), false);
    assert.ok(await page.getByRole("link", { name: mainNav[2].label, exact: true }).isVisible());
    await context.close();
  });
});

describe("home page", () => {
  test("type sizes, 16px margins and a full-width 48px call to action", async () => {
    const { context, page } = await phone();
    await page.goto("/");
    const title = await styleOf(page.getByRole("heading", { level: 1, name: homeHero.title }));
    assert.ok(title.fontSize >= 20 && title.fontSize <= 24, `title ${title.fontSize}px`);
    assert.ok(Math.abs(title.letterSpacing - 0.2) < 0.03, `title tracking ${title.letterSpacing}em`);
    const section = await styleOf(page.getByRole("heading", { level: 2, name: styleSectionTitle }));
    assert.ok(section.fontSize >= 20 && section.fontSize <= 24, `section heading ${section.fontSize}px`);
    assert.ok(Math.abs(section.letterSpacing - 0.2) < 0.03, `section heading tracking ${section.letterSpacing}em`);

    const paragraph = await styleOf(page.getByText(homeHero.paragraph.slice(0, 30)).filter({ visible: true }));
    assert.equal(paragraph.fontSize, 16, "body text");
    assert.equal(Math.round(paragraph.x), 16, "16px left margin");
    assert.equal(Math.round(paragraph.width), 390 - 32, "16px right margin");

    const cta = await styleOf(page.getByRole("link", { name: homeHero.cta.label, exact: true }).filter({ visible: true }));
    assert.equal(cta.fontSize, 14, "button text");
    assert.ok(cta.height >= 48, `button ${cta.height}px high`);
    assert.equal(Math.round(cta.x), 16);
    assert.equal(Math.round(cta.width), 390 - 32, "full width");

    const tiles = await page.locator("main ul > li").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
    assert.equal(new Set(tiles).size, 2, "style tiles in two columns");
    assert.equal(Math.min(...tiles), 16);
    await assertSmallestText(page, "home");
    await context.close();
  });
});

describe("fabric step", () => {
  test("families in two columns; a tap slides to that family's 10 swatches, 2 columns by 5 rows", async () => {
    const { context, page } = await phone();
    await page.goto("/design");
    const title = await styleOf(heading(page));
    assert.ok(title.fontSize >= 20 && title.fontSize <= 24, `title ${title.fontSize}px`);
    assert.ok(Math.abs(title.letterSpacing - 0.2) < 0.03, `title tracking ${title.letterSpacing}em`);

    const families = page.getByRole("list", { name: "Fabric families" }).getByRole("button");
    assert.equal(await families.count(), fabricFamilies.length);
    const boxes = await families.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((b) => ({ x: Math.round(b.x), y: Math.round(b.y) })));
    assert.equal(new Set(boxes.map((b) => b.x)).size, 2, "two columns");
    assert.equal(new Set(boxes.map((b) => b.y)).size, 3, "three rows");
    assert.equal(Math.min(...boxes.map((b) => b.x)), 16, "16px margin");
    await assertSmallestText(page, "fabric families");
    assert.equal(await nextButton(page).isDisabled(), true);

    await familyButton(page, "Worsted Wool").tap();
    const swatches = page.getByRole("radiogroup", { name: "Worsted Wool swatches" });
    await swatches.waitFor();
    const back = page.getByRole("button", { name: "Worsted Wool, selected. Show all fabric families" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.endsWith("Show all fabric families"));
    assert.ok((await styleOf(back)).height >= 48, "back control is a 48px target");
    assert.notEqual(await page.locator('ul[aria-label="Fabric families"]').getAttribute("inert"), null, "the families panel is inert");
    assert.equal(await swatches.locator("xpath=..").getAttribute("inert"), null, "the swatch panel is not");

    const cells = swatches.locator("label");
    assert.equal(await cells.count(), 10);
    await page.waitForTimeout(400); // let the slide finish before measuring
    const cellBoxes = await cells.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), right: b.right })));
    assert.equal(new Set(cellBoxes.map((b) => b.x)).size, 2, "two columns");
    assert.equal(new Set(cellBoxes.map((b) => b.y)).size, 5, "five rows");
    assert.ok(cellBoxes.every((b) => b.x >= 16 && b.right <= 390 - 16 + 0.5), "inside the 16px margins");
    await assertSmallestText(page, "swatches");

    await swatches.locator('label:has(input[value="navyPinstripe"])').tap();
    assert.equal(await swatches.getByRole("radio", { name: "navy pinstripe, +AED 99.00" }).isChecked(), true);
    assert.equal(await nextButton(page).isEnabled(), true);

    await back.tap();
    await page.getByRole("list", { name: "Fabric families" }).waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-pressed") === "true");
    assert.equal(await familyButton(page, "Worsted Wool").getAttribute("aria-pressed"), "true");
    assert.equal(await nextButton(page).isEnabled(), true, "the swatch stays chosen");
    await context.close();
  });

  test("BACK and NEXT are full width, at least 48px high, with 14px text; NEXT moves on", async () => {
    const { context, page } = await phone();
    await page.goto("/design");
    await familyButton(page, "Tweed").tap();
    await page.getByRole("radiogroup", { name: "Tweed swatches" }).locator('label:has(input[value="camel"])').tap();
    for (const button of [backButton(page), nextButton(page)]) {
      const s = await styleOf(button);
      assert.ok(s.height >= 48, `${s.height}px high`);
      assert.equal(s.fontSize, 14);
      assert.equal(Math.round(s.x), 16);
      assert.equal(Math.round(s.width), 390 - 32, "full width");
    }
    const old = await heading(page).elementHandle();
    await nextButton(page).tap();
    await page.waitForFunction((el) => !el?.isConnected, old);
    assert.equal((await heading(page).textContent())?.trim(), "STYLE YOUR SUIT JACKET");
    await context.close();
  });

  test("works without hover: touch devices don't match (hover: hover)", async () => {
    const { context, page } = await phone();
    await page.goto("/design");
    assert.equal(await page.evaluate(() => matchMedia("(hover: hover)").matches), false);
    await familyButton(page, "Linen").tap();
    await page.getByRole("radiogroup", { name: "Linen swatches" }).waitFor();
    await context.close();
  });
});

describe("motion", () => {
  async function durations(page: Page) {
    await page.goto("/design");
    const slider = page.getByRole("list", { name: "Fabric families" }).locator("xpath=..");
    const menu = page.locator(`[id="${await menuButton(page).getAttribute("aria-controls")}"]`);
    // The longest transition in ms; 0 when transitions are switched off (transition-property: none).
    const longest = (el: Element) => {
      const style = getComputedStyle(el);
      if (style.transitionProperty === "none") return 0;
      return Math.max(...style.transitionDuration.split(",").map((d) => parseFloat(d) * (d.trim().endsWith("ms") ? 1 : 1000)));
    };
    return { slider: await slider.evaluate(longest), menu: await menu.evaluate(longest) };
  }

  test("transitions are short (at most 300ms)", async () => {
    const { context, page } = await phone();
    const d = await durations(page);
    assert.ok(d.slider > 0 && d.slider <= 300, `slide ${d.slider}ms`);
    assert.ok(d.menu > 0 && d.menu <= 300, `menu ${d.menu}ms`);
    await context.close();
  });

  test("with reduced motion there are no transitions", async () => {
    const { context, page } = await phone(390, { reducedMotion: "reduce" });
    const d = await durations(page);
    assert.equal(d.slider, 0, "slide");
    assert.equal(d.menu, 0, "menu");
    await context.close();
  });
});
