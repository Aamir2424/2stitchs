// Task 8 browser checks (tasks.md 8 and 10.0a): the redirect to the order confirmation, its copy
// and reference, refresh and direct open, real 404s for HTML and RSC, no private data in any
// response, Back and Forward, and START A NEW DESIGN. Production build, temporary ORDERS_DIR.
// The tests in this file run in order and share one submitted order.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { BrowserContext, Page, Response } from "playwright";
import { fabricLayout } from "@/src/config/fabrics.config";
import { orderConfirmation } from "@/src/content/pages";
import { example, storedCustomer, validCustomer } from "../helpers/fixtures";
import { startHarness, type Harness } from "./harness";
import { heading, nextButton, submitOrderButton, walk } from "./wizard";

const CONFIRMATION_URL = /\/order\/([0-9a-f-]{36})\/confirmation$/;

/** What must never reach the browser after submission: the details, and the order's price. */
const PRIVATE = [storedCustomer.name, storedCustomer.email, storedCustomer.phone, "971 50", "1267"];

let h: Harness;
let context: BrowserContext;
let page: Page;
let orderId: string;
let storedBefore: string;
/** Bodies of the server-built responses since SUBMIT ORDER, read as they arrive (bodyOf). */
const bodies: Promise<{ url: string; body: string }>[] = [];
/** The submitOrder action's response, captured in flight (the browser drops it after the redirect). */
let actionBody = "";

before(async () => {
  h = await startHarness();
  ({ context, page } = await h.newPage());
});
after(async () => {
  await h?.stop();
});

/** The text of a response the server built for this request. Build assets (/_next/static) and
 * images are the same for every visitor, so they can't carry an order's data and are skipped. */
async function bodyOf(response: Response): Promise<string> {
  const type = response.headers()["content-type"] ?? "";
  if (new URL(response.url()).pathname.startsWith("/_next/static/") || !/text|json|javascript|x-component/.test(type)) return "";
  try {
    return (await response.body()).toString("utf8");
  } catch {
    return ""; // Redirects and aborted requests have no body.
  }
}

function assertNoPrivateData(text: string, where: string) {
  const lower = text.toLowerCase();
  for (const secret of PRIVATE) assert.ok(!lower.includes(secret.toLowerCase()), `${where} contains "${secret}"`);
}

describe("Task 8: order confirmation", () => {
  test("SUBMIT ORDER redirects to the confirmation of the stored order, replacing the wizard in history", async () => {
    await page.goto("/");
    await walk(page, example("E5").selections, validCustomer);
    await page.route("**/design", async (route) => {
      if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
      const response = await route.fetch();
      actionBody = await response.text();
      await route.fulfill({ response, body: actionBody });
    });
    page.on("response", (r) => bodies.push(bodyOf(r).then((body) => ({ url: r.url(), body }))));
    await submitOrderButton(page).click();
    await page.waitForURL(CONFIRMATION_URL);
    await page.waitForLoadState("networkidle");

    const files = await h.store.files();
    assert.equal(files.length, 1);
    orderId = files[0].slice(0, -5);
    assert.equal(new URL(page.url()).pathname, `/order/${orderId}/confirmation`);
    storedBefore = JSON.stringify(await h.store.read(orderId));
  });

  test("shows the approved copy and the real reference, and nothing else about the order", async () => {
    assert.equal((await heading(page).textContent())?.trim(), orderConfirmation.title);
    const paragraphs = (await page.locator("main p").allTextContents()).map((t) => t.trim());
    assert.deepEqual(paragraphs, [orderConfirmation.message, orderId]);
    const link = page.getByRole("link", { name: orderConfirmation.newDesignLabel, exact: true });
    assert.equal(await link.getAttribute("href"), orderConfirmation.newDesignHref);
    const text = (await page.locator("main").innerText()).trim();
    assert.ok(!/AED|EXC\. VAT|MEASUREMENT/i.test(text), "no price or order details on the page");
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
  });

  test("no private data in the HTML, the RSC payload or any response since SUBMIT ORDER", async () => {
    assert.ok(actionBody.includes(orderId), "the submitOrder response was captured and carries the reference");
    assertNoPrivateData(actionBody, "the submitOrder response");
    const read = await Promise.all(bodies);
    assert.ok(read.length > 0);
    for (const { url, body } of read) assertNoPrivateData(body, `response ${url}`);

    const html = await page.request.get(page.url());
    assert.equal(html.status(), 200);
    assertNoPrivateData(await html.text(), "confirmation HTML");
    assert.ok((await html.text()).includes(orderId));

    // A client-side (RSC) request for the page. Next.js may first redirect a request without its
    // cache-busting parameter; whatever the final response is, it holds nothing private.
    const rsc = await page.request.get(page.url(), { headers: { RSC: "1" } });
    assert.ok(rsc.status() < 400, `RSC status ${rsc.status()}`);
    assertNoPrivateData(await rsc.text(), "confirmation RSC");
  });

  test("a refresh and a direct open in a new browser show the same reference", async () => {
    await page.reload();
    assert.equal((await page.locator("main p").nth(1).textContent())?.trim(), orderId);
    const fresh = await h.newPage();
    const response = await fresh.page.goto(`/order/${orderId}/confirmation`);
    assert.equal(response?.status(), 200);
    assert.equal((await fresh.page.locator("main p").nth(1).textContent())?.trim(), orderId);
    await fresh.context.close();
    assert.equal((await h.store.files()).length, 1);
  });

  test("invalid, malformed, non-v4, upper-case and unknown references are a real 404, for HTML and RSC", async () => {
    const references = {
      invalid: "abc",
      malformed: "3f2b8c1e9a4d4e6f8b7a1c2d3e4f5a6b",
      "non-v4": "3f2b8c1e-9a4d-1e6f-8b7a-1c2d3e4f5a6b",
      "upper-case": orderId.toUpperCase(),
      "unknown v4": "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
      "path-like": "..%2F..%2Fetc%2Fpasswd",
    };
    for (const [kind, reference] of Object.entries(references)) {
      const url = `/order/${reference}/confirmation`;
      const html = await page.request.get(url, { maxRedirects: 0 });
      assert.equal(html.status(), 404, `${kind} (HTML)`);
      const rsc = await page.request.get(url, { headers: { RSC: "1" }, maxRedirects: 0 });
      assert.equal(rsc.status(), 404, `${kind} (RSC)`);
    }
    const fresh = await h.newPage();
    const response = await fresh.page.goto(`/order/${references["unknown v4"]}/confirmation`);
    assert.equal(response?.status(), 404, "a browser navigation gets the 404 too");
    await fresh.context.close();
  });

  test("Back leaves the confirmation for the page before the wizard, and Forward returns; nothing is sent again", async () => {
    await page.goBack({ waitUntil: "load" });
    await page.waitForURL((url) => url.pathname === "/");
    await page.waitForLoadState("networkidle");
    await page.goForward({ waitUntil: "load" });
    await page.waitForURL(CONFIRMATION_URL);
    assert.equal(new URL(page.url()).pathname, `/order/${orderId}/confirmation`);
    assert.equal((await page.locator("main p").nth(1).textContent())?.trim(), orderId);
    assert.deepEqual(await h.store.files(), [`${orderId}.json`]);
  });

  test("START A NEW DESIGN opens a fresh, empty wizard and leaves the order untouched", async () => {
    const navigation = page.waitForEvent("framenavigated");
    await page.getByRole("link", { name: orderConfirmation.newDesignLabel, exact: true }).click();
    await navigation;
    await page.waitForURL(/\/design$/);
    assert.equal((await heading(page).textContent())?.trim(), fabricLayout.title);
    assert.equal(await page.locator('main input[type="radio"]:checked').count(), 0, "no fabric chosen");
    assert.equal(await nextButton(page).isDisabled(), true);
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    assertNoPrivateData(storage, "web storage");

    await page.goBack({ waitUntil: "load" });
    await page.waitForURL(CONFIRMATION_URL);
    assert.deepEqual(await h.store.files(), [`${orderId}.json`]);
    assert.equal(JSON.stringify(await h.store.read(orderId)), storedBefore, "the stored order is unchanged");
    await context.close();
  });
});
