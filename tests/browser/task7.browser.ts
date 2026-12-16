// Task 7 browser checks (tasks.md 7.2, 7.3 and 10.0a): the customer details step, the summary's
// CUSTOMER DETAILS block and SUBMIT ORDER, submissions through the real control, and the failure
// paths. Production build, temporary ORDERS_DIR (harness.ts).

import assert from "node:assert/strict";
import { chmod } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import type { Page, Route } from "playwright";
import type { OrderRecord } from "@/src/server/orders";
import { customerDetailsStep } from "@/src/config/steps.config";
import { submitFailureCopy, summaryCopy } from "@/src/config/summary.config";
import { formatPrice } from "@/src/lib/pricing";
import { completeSelections, example, storedCustomer, validCustomer } from "../helpers/fixtures";
import { startHarness, type Harness } from "./harness";
import {
  advance,
  backButton,
  detailsInput,
  heading,
  nextButton,
  submitOrderButton,
  summaryTotal,
  walk,
} from "./wizard";

const CONFIRMATION_URL = /\/order\/([0-9a-f-]{36})\/confirmation$/;

let h: Harness;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.stop();
});

/** Order files written since `before`. */
async function newOrders(before: string[]): Promise<string[]> {
  return (await h.store.files()).filter((f) => !before.includes(f)).map((f) => f.slice(0, -5));
}

function customerBlock(page: Page) {
  return page.locator(`main section:has(> h2:text-is("${summaryCopy.customerDetails}"))`);
}

/** The summary's failure message (Next.js has its own role="alert" route announcer outside main). */
function summaryAlert(page: Page) {
  return page.locator('main [role="alert"]');
}

/** The summary's failure message lines. */
async function alertLines(page: Page): Promise<string[]> {
  const alert = summaryAlert(page);
  await alert.waitFor();
  return (await alert.locator("span").allTextContents()).map((t) => t.trim());
}

/** Rewrites the body of the next submitOrder request (the server action POST to /design), once. */
async function tamperNextSubmission(page: Page, change: (args: { selections: Record<string, unknown>; customer: Record<string, unknown> } & Record<string, unknown>) => void) {
  let used = false;
  await page.route("**/design", async (route: Route) => {
    const request = route.request();
    if (used || request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    used = true;
    const body = JSON.parse(request.postData() ?? "null");
    assert.ok(Array.isArray(body) && body.length === 1, "the action is called with one plain JSON argument");
    change(body[0]);
    await route.fallback({ postData: JSON.stringify(body) });
  });
}

describe("Task 7.2: the customer details step", () => {
  test("shown-step counts are 28, 29 and 30, with the details step between the last measurement and the summary", async () => {
    const { context, page } = await h.newPage();
    const cases = [
      ["2-Piece, pants NO", completeSelections(), 28],
      ["3-Piece, pants NO", completeSelections({ jacketStyle: "threePiece", waistcoat: "uShaped" }), 29],
      [
        "3-Piece, pants YES",
        completeSelections({ jacketStyle: "threePiece", waistcoat: "uShaped", pantsFabricChoice: "yes", pantsFabric: { family: "tweed", swatch: "camel" } }),
        30,
      ],
    ] as const;
    for (const [name, selections, count] of cases) {
      const steps = await walk(page, selections, validCustomer);
      assert.equal(steps.length, count, name);
      assert.deepEqual(steps.slice(-3), ["measureWrist", "customerDetails", "summary"], name);
    }
    await context.close();
  });

  test("copy, NEXT gating, messages only after leaving a field, limits, BACK and NEXT, and no storage", async () => {
    const { context, page } = await h.newPage();
    await walk(page, completeSelections(), validCustomer, "customerDetails");

    // Approved copy.
    const subtitle = page.locator("main h1 + p");
    assert.equal((await subtitle.textContent())?.trim(), customerDetailsStep.subtitle);
    assert.notEqual(await subtitle.evaluate((el) => getComputedStyle(el).textTransform), "uppercase", "the subtitle is sentence case");
    const labels = (await page.locator("main form label").allTextContents()).map((t) => t.trim());
    assert.deepEqual(labels, ["FULL NAME", "EMAIL ADDRESS", "PHONE NUMBER"]);

    // Limits match the server's (100 / 254 / 30).
    for (const [field, max] of [["name", "100"], ["email", "254"], ["phone", "30"]] as const) {
      assert.equal(await detailsInput(page, field).getAttribute("maxlength"), max, field);
    }

    // NEXT stays disabled until all three details are valid.
    assert.equal(await nextButton(page).isDisabled(), true, "empty");
    await detailsInput(page, "name").fill(validCustomer.name);
    await detailsInput(page, "email").fill(validCustomer.email);
    assert.equal(await nextButton(page).isDisabled(), true, "no phone yet");

    // A message appears only after the field is left, with the approved wording, and moves no input.
    const boxes = async () => Promise.all((["name", "email", "phone"] as const).map((f) => detailsInput(page, f).boundingBox()));
    const messageOf = async (field: "name" | "email" | "phone") => {
      const id = await detailsInput(page, field).getAttribute("aria-describedby");
      return ((await page.locator(`[id="${id}"]`).textContent()) ?? "").trim();
    };
    const before = await boxes();
    await detailsInput(page, "phone").fill("123");
    assert.equal(await messageOf("phone"), "", "no message while typing");
    await detailsInput(page, "phone").press("Tab");
    assert.equal(await messageOf("phone"), customerDetailsStep.errors.phone);
    assert.equal(await detailsInput(page, "phone").getAttribute("aria-invalid"), "true");
    await detailsInput(page, "email").fill("not-an-email");
    await detailsInput(page, "email").press("Tab");
    assert.equal(await messageOf("email"), customerDetailsStep.errors.email);
    await detailsInput(page, "name").fill(" ");
    await detailsInput(page, "name").press("Tab");
    assert.equal(await messageOf("name"), customerDetailsStep.errors.name);
    assert.deepEqual(await boxes(), before, "the messages don't move any input");
    assert.equal(await nextButton(page).isDisabled(), true);

    // Fixing every field clears the messages and enables NEXT.
    for (const field of ["name", "email", "phone"] as const) await detailsInput(page, field).fill(validCustomer[field]);
    for (const field of ["name", "email", "phone"] as const) assert.equal(await messageOf(field), "", field);
    assert.equal(await nextButton(page).isEnabled(), true);

    // The details survive BACK and NEXT.
    await advance(page, backButton(page));
    await advance(page, nextButton(page));
    assert.equal((await heading(page).textContent())?.trim(), customerDetailsStep.title);
    for (const field of ["name", "email", "phone"] as const) {
      assert.equal((await detailsInput(page, field).inputValue()).trim(), validCustomer[field].trim(), field);
    }

    // Typing stops at the limit.
    await detailsInput(page, "phone").fill("");
    await detailsInput(page, "phone").pressSequentially("1".repeat(31));
    assert.equal((await detailsInput(page, "phone").inputValue()).length, 30, "typing stops at the limit");
    await detailsInput(page, "phone").fill(validCustomer.phone);

    // Nothing is kept in storage, cookies or the URL.
    const secrets = [validCustomer.name.trim(), storedCustomer.email, "971"];
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
    const cookies = JSON.stringify(await context.cookies());
    for (const secret of secrets) {
      assert.ok(!storage.toLowerCase().includes(secret.toLowerCase()), `not in web storage: ${secret}`);
      assert.ok(!cookies.toLowerCase().includes(secret.toLowerCase()), `not in cookies: ${secret}`);
      assert.ok(!decodeURIComponent(page.url()).toLowerCase().includes(secret.toLowerCase()), `not in the URL: ${secret}`);
    }
    assert.equal(new URL(page.url()).pathname, "/design");
    await context.close();
  });
});

describe("Task 7.3: summary and SUBMIT ORDER", () => {
  for (const [id, total] of [["E1", 699], ["E3", 1397], ["E5", 1267], ["E6", 1234]] as const) {
    test(`${id}: the summary shows AED ${total}, and the real control stores it with that total and the details`, async () => {
      const { context, page } = await h.newPage();
      const before = await h.store.files();
      const { selections } = example(id);
      await walk(page, selections, validCustomer);

      assert.equal(await summaryTotal(page), formatPrice(total));
      const shown = (await customerBlock(page).locator("dd").allTextContents()).map((t) => t.trim());
      assert.deepEqual(shown, [storedCustomer.name, storedCustomer.email, storedCustomer.phone]);

      // CUSTOMER DETAILS is the last review block, and SUBMIT ORDER sits below it, beside BACK.
      const blocks = await page.locator("main section section").evaluateAll((els) => els.map((el) => el.querySelector("h2")?.textContent?.trim()));
      assert.equal(blocks.at(-1), summaryCopy.customerDetails);
      const blockBox = (await customerBlock(page).boundingBox())!;
      const submitBox = (await submitOrderButton(page).boundingBox())!;
      const backBox = (await backButton(page).boundingBox())!;
      assert.ok(submitBox.y >= blockBox.y + blockBox.height, "SUBMIT ORDER is below the CUSTOMER DETAILS block");
      assert.equal(Math.round(submitBox.y), Math.round(backBox.y), "in the same row as BACK");
      assert.equal(await submitOrderButton(page).isEnabled(), true);

      await submitOrderButton(page).click();
      await page.waitForURL(CONFIRMATION_URL);
      const orderId = CONFIRMATION_URL.exec(page.url())![1];
      assert.deepEqual(await newOrders(before), [orderId]);

      const record = (await h.store.read(orderId)) as OrderRecord;
      assert.deepEqual(record.pricing, { total, currency: "AED", vatIncluded: false });
      assert.deepEqual(
        { name: record.customerName, email: record.customerEmail, phone: record.customerPhone },
        storedCustomer,
      );
      assert.deepEqual(record.selections, selections);
      await context.close();
    });
  }

  test("a tampered total, on screen or in the request, is ignored", async () => {
    const { context, page } = await h.newPage();
    const before = await h.store.files();
    await walk(page, example("E6").selections, validCustomer);
    await page.locator("main p", { hasText: summaryCopy.totalPrice }).locator("xpath=following-sibling::div[1]/span[1]").evaluate((el) => {
      el.textContent = "AED 1.00";
    });
    await tamperNextSubmission(page, (args) => {
      Object.assign(args, { total: 1, price: 1, pricing: { total: 1, currency: "USD" } });
      Object.assign(args.selections, { total: 1, priceDelta: -1233 });
    });
    await submitOrderButton(page).click();
    await page.waitForURL(CONFIRMATION_URL);
    const [orderId] = await newOrders(before);
    const record = (await h.store.read(orderId)) as OrderRecord;
    assert.deepEqual(record.pricing, { total: 1234, currency: "AED", vatIncluded: false });
    assert.deepEqual(record.selections, example("E6").selections);
    await context.close();
  });

  test("a double click, or two clicks in the same tick, stores one order", async () => {
    for (const how of ["dblclick", "same tick"] as const) {
      const { context, page } = await h.newPage();
      const before = await h.store.files();
      await walk(page, example("E1").selections, validCustomer);
      if (how === "dblclick") {
        await submitOrderButton(page).dblclick();
      } else {
        await submitOrderButton(page).evaluate((button: HTMLButtonElement) => {
          button.click();
          button.click();
          button.click();
        });
      }
      await page.waitForURL(CONFIRMATION_URL);
      await page.waitForLoadState("networkidle");
      assert.equal((await newOrders(before)).length, 1, how);
      await context.close();
    }
  });

  test("the summary can't be reached with invalid details", async () => {
    const { context, page } = await h.newPage();
    await walk(page, completeSelections(), validCustomer);
    await advance(page, backButton(page));
    await detailsInput(page, "email").fill("broken@");
    assert.equal(await nextButton(page).isDisabled(), true);
    await context.close();
  });

  test("failures keep the wizard and its data, never navigate, and allow a retry; after success the control stays disabled", async () => {
    const { context, page } = await h.newPage();
    const before = await h.store.files();
    await walk(page, example("E5").selections, validCustomer);
    const expectStillOnSummary = async (what: string) => {
      assert.equal(new URL(page.url()).pathname, "/design", what);
      assert.equal((await heading(page).textContent())?.trim(), summaryCopy.title, what);
      assert.equal(await summaryTotal(page), formatPrice(1267), what);
      const shown = (await customerBlock(page).locator("dd").allTextContents()).map((t) => t.trim());
      assert.deepEqual(shown, [storedCustomer.name, storedCustomer.email, storedCustomer.phone], what);
      assert.equal(await submitOrderButton(page).isEnabled(), true, `${what}: retry is possible`);
      assert.deepEqual(await newOrders(before), [], `${what}: nothing stored`);
    };

    // The server rejects the order (selections changed in flight).
    await tamperNextSubmission(page, (args) => {
      args.selections.cuff = "double";
    });
    await submitOrderButton(page).click();
    assert.deepEqual(await alertLines(page), [submitFailureCopy.invalidOrder]);
    await expectStillOnSummary("rejected order");

    // The server rejects a detail: the approved field message is shown.
    await tamperNextSubmission(page, (args) => {
      args.customer.email = "not-an-email";
      args.customer.phone = "12";
    });
    await submitOrderButton(page).click();
    await summaryAlert(page).getByText(customerDetailsStep.errors.email).waitFor();
    assert.deepEqual(await alertLines(page), [customerDetailsStep.errors.email, customerDetailsStep.errors.phone]);
    await expectStillOnSummary("rejected details");

    // The store can't be written.
    await chmod(h.store.dir, 0o500);
    try {
      await submitOrderButton(page).click();
      await summaryAlert(page).getByText(submitFailureCopy.unavailable).waitFor();
      assert.deepEqual(await alertLines(page), [submitFailureCopy.unavailable]);
    } finally {
      await chmod(h.store.dir, 0o700);
    }
    await expectStillOnSummary("store unavailable");

    // The browser is offline.
    await context.setOffline(true);
    await submitOrderButton(page).click();
    await summaryAlert(page).getByText(submitFailureCopy.unavailable).waitFor();
    await context.setOffline(false);
    await expectStillOnSummary("offline");

    // Retry succeeds. The confirmation load is held back (204: the browser stays on the page), so
    // the summary can be checked after the server has stored the order.
    await page.route(CONFIRMATION_URL, (route) => route.fulfill({ status: 204 }));
    const response = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
    await submitOrderButton(page).click();
    await response;
    await page.waitForRequest(CONFIRMATION_URL);
    assert.equal((await newOrders(before)).length, 1, "the retry stored the order");
    assert.equal(await submitOrderButton(page).isDisabled(), true, "SUBMIT ORDER stays disabled after success");
    await page.waitForTimeout(500);
    assert.equal(await submitOrderButton(page).isDisabled(), true, "and stays disabled");
    assert.equal((await newOrders(before)).length, 1);
    await context.close();
  });
});
