// The public order confirmation lookup, getOrderReference() (src/server/orders.ts), and proxy.ts,
// which turns an unknown reference into a real 404 by rewriting to a path no route serves.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { NextRequest } from "next/server";
import { submitOrder } from "@/app/design/actions";
import { orderConfirmationPath } from "@/src/lib/order-paths";
import { getOrderReference, type OrderRecord } from "@/src/server/orders";
import { config, proxy } from "@/proxy";
import { completeSelections, validCustomer } from "./helpers/fixtures";
import { createTempOrdersDir, type TempOrdersDir } from "./helpers/orders-dir";

const NOT_FOUND_PATH = "/order-not-found";

let store: TempOrdersDir;
beforeEach(async () => {
  store = await createTempOrdersDir();
});
afterEach(async () => {
  await store.cleanup();
});

async function storeOrder(): Promise<string> {
  const result = await submitOrder({ selections: completeSelections(), customer: { ...validCustomer } });
  assert.ok(result.ok);
  return result.orderId;
}

/** A well-formed v4 reference that no stored order has. */
const unknownV4 = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

/** References the lookup must refuse without reading anything. */
const malformed = [
  "",
  "abc",
  "not-a-uuid",
  "3f2b8c1e9a4d4e6f8b7a1c2d3e4f5a6b",
  "3F2B8C1E-9A4D-4E6F-8B7A-1C2D3E4F5A6B",
  "3f2b8c1e-9a4d-1e6f-8b7a-1c2d3e4f5a6b",
  "3f2b8c1e-9a4d-4e6f-7b7a-1c2d3e4f5a6b",
  `${unknownV4}.json`,
  `../${unknownV4}`,
  "../../etc/passwd",
];

describe("getOrderReference", () => {
  test("returns the reference of a stored order, and nothing else", async () => {
    const id = await storeOrder();
    assert.equal(await getOrderReference(id), id);
  });

  test("null for a well-formed reference with no order", async () => {
    await storeOrder();
    assert.equal(await getOrderReference(unknownV4), null);
  });

  test("null for malformed, upper-case and non-v4 references and non-strings", async () => {
    for (const id of [...malformed, undefined, null, 1, {}, ["x"]]) {
      assert.equal(await getOrderReference(id), null, JSON.stringify(id));
    }
  });

  test("a v4 file that isn't a valid order record is not found", async () => {
    const id = await storeOrder();
    const record = (await store.read(id)) as OrderRecord;
    const copyAs = (copyId: string, changes: Partial<Record<keyof OrderRecord, unknown>> = {}) =>
      JSON.stringify({ ...record, id: copyId, ...changes });

    // Control: an exact copy under its own id is found, so each failure below is the change's doing.
    const control = "4a0c1d2e-3f40-4b5c-9d6e-7f8091a2b3c0";
    await writeFile(path.join(store.dir, `${control}.json`), copyAs(control));
    assert.equal(await getOrderReference(control), control);

    const broken: [string, (copyId: string) => string][] = [
      ["not JSON", () => "{ not json"],
      ["id differs from the file name", () => copyAs(control)],
      ["no phone number", (copyId) => copyAs(copyId, { customerPhone: undefined })],
      ["zero total", (copyId) => copyAs(copyId, { pricing: { total: 0, currency: "AED", vatIncluded: false } })],
      ["unknown schema version", (copyId) => copyAs(copyId, { schemaVersion: 2 })],
      ["incomplete selections", (copyId) => copyAs(copyId, { selections: { ...record.selections, cuff: undefined } })],
    ];
    for (const [index, [name, body]] of broken.entries()) {
      const brokenId = `4a0c1d2e-3f40-4b5c-9d6e-7f8091a2b3c${index + 1}`;
      await writeFile(path.join(store.dir, `${brokenId}.json`), body(brokenId));
      assert.equal(await getOrderReference(brokenId), null, name);
    }
  });

  test("null for every reference when ORDERS_DIR is not configured", async () => {
    const id = await storeOrder();
    delete process.env.ORDERS_DIR;
    assert.equal(await getOrderReference(id), null);
  });

  test("the confirmation path carries the reference", async () => {
    const id = await storeOrder();
    assert.equal(orderConfirmationPath(id), `/order/${id}/confirmation`);
  });
});

describe("proxy.ts", () => {
  function request(pathname: string, headers: Record<string, string> = {}) {
    return new NextRequest(new URL(pathname, "http://localhost:3000"), { headers });
  }

  function rewrittenTo(response: Response): string | null {
    const target = response.headers.get("x-middleware-rewrite");
    return target === null ? null : new URL(target).pathname;
  }

  test("runs only on the confirmation route", () => {
    assert.deepEqual(config, { matcher: "/order/:id/confirmation" });
  });

  test("a stored order passes through to the page", async () => {
    const id = await storeOrder();
    const response = await proxy(request(orderConfirmationPath(id)));
    assert.equal(response.headers.get("x-middleware-next"), "1");
    assert.equal(rewrittenTo(response), null);
  });

  test("an unknown reference is rewritten to a path no route serves", async () => {
    await storeOrder();
    const response = await proxy(request(`/order/${unknownV4}/confirmation`));
    assert.equal(rewrittenTo(response), NOT_FOUND_PATH);
    assert.equal(response.headers.get("x-middleware-next"), null);
  });

  test("malformed, upper-case and non-v4 references are rewritten", async () => {
    for (const id of malformed.filter((m) => m !== "" && !m.includes("/"))) {
      const response = await proxy(request(`/order/${encodeURIComponent(id)}/confirmation`));
      assert.equal(rewrittenTo(response), NOT_FOUND_PATH, id);
    }
  });

  test("a bad percent-encoding is rewritten instead of throwing", async () => {
    const response = await proxy(request("/order/%E0%A4%A/confirmation"));
    assert.equal(rewrittenTo(response), NOT_FOUND_PATH);
  });

  test("RSC requests for an unknown reference are rewritten too", async () => {
    const response = await proxy(request(`/order/${unknownV4}/confirmation?_rsc=abc`, { RSC: "1" }));
    assert.equal(rewrittenTo(response), NOT_FOUND_PATH);
  });

  test("every reference is rewritten when ORDERS_DIR is not configured", async () => {
    const id = await storeOrder();
    delete process.env.ORDERS_DIR;
    const response = await proxy(request(orderConfirmationPath(id)));
    assert.equal(rewrittenTo(response), NOT_FOUND_PATH);
  });

  test("the rewrite target is not a route in the app", () => {
    const app = path.resolve("app");
    assert.ok(existsSync(app));
    assert.equal(existsSync(path.join(app, NOT_FOUND_PATH.slice(1))), false);
  });
});
