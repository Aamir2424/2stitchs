// Order submission: the submitOrder server action (app/design/actions.ts) and createOrder()
// (src/server/orders.ts), called directly as any client could call them. Every test that stores an
// order uses a fresh temporary ORDERS_DIR (helpers/orders-dir.ts).

import assert from "node:assert/strict";
import { chmod, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, test, type TestContext } from "node:test";
import { submitOrder, type SubmitOrderInput } from "@/app/design/actions";
import { createOrder, type OrderRecord } from "@/src/server/orders";
import { clone, completeSelections, example, measurements, storedCustomer, validCustomer } from "./helpers/fixtures";
import { createTempOrdersDir, type TempOrdersDir } from "./helpers/orders-dir";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function input(selections: unknown, customer: Record<string, unknown> = validCustomer): SubmitOrderInput {
  return { selections: clone(selections), customer: clone(customer) as SubmitOrderInput["customer"] };
}

/** Silences and counts the action's console.error for a storage failure. */
function muteErrors(t: TestContext) {
  return t.mock.method(console, "error", () => {});
}

let store: TempOrdersDir;
beforeEach(async () => {
  store = await createTempOrdersDir();
});
afterEach(async () => {
  await store.cleanup();
});

describe("successful submissions", () => {
  for (const [id, total] of [["E1", 699], ["E3", 1397], ["E5", 1267], ["E6", 1234]] as const) {
    test(`${id} is stored with the server-computed total AED ${total}`, async () => {
      const before = Date.now();
      const result = await submitOrder(input(example(id).selections));
      assert.equal(result.ok, true);
      if (!result.ok) return;
      assert.match(result.orderId, UUID_V4);
      assert.deepEqual(await store.files(), [`${result.orderId}.json`]);

      const record = (await store.read(result.orderId)) as OrderRecord;
      assert.deepEqual(Object.keys(record).sort(), [
        "customerEmail", "customerName", "customerPhone", "id", "pricing", "schemaVersion", "selections", "status", "submittedAt",
      ]);
      assert.equal(record.schemaVersion, 1);
      assert.equal(record.id, result.orderId);
      assert.equal(record.status, "submitted");
      const submittedAt = Date.parse(record.submittedAt);
      assert.ok(submittedAt >= before - 1000 && submittedAt <= Date.now() + 1000, "server time");
      assert.equal(new Date(submittedAt).toISOString(), record.submittedAt, "ISO 8601");
      assert.deepEqual(record.pricing, { total, currency: "AED", vatIncluded: false });
      assert.deepEqual(record.selections, example(id).selections);
    });
  }

  test("customer details are stored normalised: trimmed, email lower-cased", async () => {
    const result = await submitOrder(input(completeSelections()));
    assert.ok(result.ok);
    const record = (await store.read(result.orderId)) as OrderRecord;
    assert.deepEqual(
      { name: record.customerName, email: record.customerEmail, phone: record.customerPhone },
      storedCustomer,
    );
  });

  test("the order file is private to the server user and no temp file is left behind", async () => {
    const result = await submitOrder(input(completeSelections()));
    assert.ok(result.ok);
    assert.deepEqual(await store.entries(), [`${result.orderId}.json`]);
    const mode = (await stat(path.join(store.dir, `${result.orderId}.json`))).mode & 0o777;
    assert.equal(mode, 0o600);
  });

  test("an empty monogram is stored as no monogram", async () => {
    const result = await submitOrder(input(completeSelections({ monogramText: "", monogramStyle: "serif" })));
    assert.ok(result.ok);
    const record = (await store.read(result.orderId)) as OrderRecord;
    assert.equal("monogramText" in record.selections, false);
    assert.equal("monogramStyle" in record.selections, false);
    assert.equal(record.pricing.total, 699);
  });
});

describe("the server decides the price", () => {
  test("price, total and delta fields sent by the client are ignored and not stored", async () => {
    const forgedSelections = { ...example("E6").selections, price: 1, total: 1, priceDelta: -1000, pricing: { total: 1 } };
    const forged = { ...input(forgedSelections), total: 1, price: 1, pricing: { total: 1, currency: "USD" } };
    const result = await submitOrder(forged as SubmitOrderInput);
    assert.ok(result.ok);
    const record = (await store.read(result.orderId)) as OrderRecord;
    assert.deepEqual(record.pricing, { total: 1234, currency: "AED", vatIncluded: false });
    assert.deepEqual(record.selections, example("E6").selections, "unknown selection fields are dropped");
  });

  test("an id, status or timestamp sent by the client is ignored", async () => {
    const forged = { ...input(completeSelections()), id: "chosen-id", orderId: "chosen-id", status: "confirmed", submittedAt: "2000-01-01T00:00:00.000Z" };
    const result = await submitOrder(forged as SubmitOrderInput);
    assert.ok(result.ok);
    assert.match(result.orderId, UUID_V4);
    const record = (await store.read(result.orderId)) as OrderRecord;
    assert.equal(record.status, "submitted");
    assert.notEqual(record.submittedAt, "2000-01-01T00:00:00.000Z");
  });
});

describe("invalid input is rejected and nothing is stored", () => {
  const invalidSelections: [string, unknown][] = [
    ["no selections", undefined],
    ["selections that aren't an object", "E1"],
    ["an array", [completeSelections()]],
    ["an unknown fabric", completeSelections({ fabric: { family: "silk", swatch: "ivory" } as never })],
    ["a swatch from another family", completeSelections({ fabric: { family: "tweed", swatch: "ivory" } as never })],
    ["an unknown option id", completeSelections({ cuff: "double" as never })],
    ["a stale waistcoat on a 2-Piece", completeSelections({ waistcoat: "doubleBreasted" })],
    ["a 3-Piece with no waistcoat", completeSelections({ jacketStyle: "threePiece" })],
    ["pants YES with no pants fabric", completeSelections({ pantsFabricChoice: "yes" })],
    ["pants NO with a pants fabric", completeSelections({ pantsFabric: { family: "linen", swatch: "ivory" } })],
    ["a missing cuff", completeSelections({ cuff: undefined })],
    ["a missing unpriced step (lapel style)", completeSelections({ lapelStyle: undefined })],
    ["14 of 15 measurements", completeSelections({ measurements: withoutMeasurement("wrist") })],
    ["a zero measurement", completeSelections({ measurements: { ...completeSelections().measurements, neck: 0 } })],
    ["a measurement with 3 decimals", completeSelections({ measurements: { ...completeSelections().measurements, neck: 15.125 } })],
    ["an unknown measurement", completeSelections({ measurements: { ...completeSelections().measurements, shoe: 10 } as never })],
    ["monogram letters without a style", completeSelections({ monogramText: "AB" })],
    ["a monogram that isn't capital letters", completeSelections({ monogramText: "ab", monogramStyle: "sans" })],
    ["a monogram over 10 letters", completeSelections({ monogramText: "ABCDEFGHIJK", monogramStyle: "sans" })],
    ["a tailor note over 10,000 characters", completeSelections({ tailorNote: "x".repeat(10_001) })],
  ];
  for (const [name, selections] of invalidSelections) {
    test(`invalidOrder: ${name}`, async () => {
      assert.deepEqual(await submitOrder(input(selections)), { ok: false, error: "invalidOrder" });
      assert.deepEqual(await store.entries(), []);
    });
  }

  test("invalidOrder when the whole input isn't an object", async () => {
    for (const value of [undefined, null, "order", 1, []]) {
      assert.deepEqual(await submitOrder(value as never), { ok: false, error: "invalidOrder" });
    }
    assert.deepEqual(await store.entries(), []);
  });

  test("invalidCustomer lists every failing field and echoes no value", async () => {
    const customer = { name: " ", email: "secret-not-an-email", phone: "12-ab" };
    const result = await submitOrder(input(completeSelections(), customer));
    assert.deepEqual(result, { ok: false, error: "invalidCustomer", fields: ["name", "email", "phone"] });
    assert.ok(!JSON.stringify(result).includes("secret-not-an-email"));
    assert.deepEqual(await store.entries(), []);
  });

  test("invalidCustomer for each single bad detail and for a missing customer", async () => {
    const cases: [Record<string, unknown> | undefined, string[]][] = [
      [{ ...validCustomer, name: "x".repeat(101) }, ["name"]],
      [{ ...validCustomer, email: "no-at-sign" }, ["email"]],
      [{ ...validCustomer, phone: "123456" }, ["phone"]],
      [{ name: validCustomer.name, email: validCustomer.email }, ["phone"]],
      [undefined, ["name", "email", "phone"]],
    ];
    for (const [customer, fields] of cases) {
      const result = await submitOrder({ selections: completeSelections(), customer } as SubmitOrderInput);
      assert.deepEqual(result, { ok: false, error: "invalidCustomer", fields });
    }
    assert.deepEqual(await store.entries(), []);
  });

  test("when both are invalid, the selections are reported first (invalidOrder)", async () => {
    const result = await submitOrder(input(completeSelections({ cuff: undefined }), { name: "", email: "", phone: "" }));
    assert.deepEqual(result, { ok: false, error: "invalidOrder" });
  });
});

describe("storage unavailable", () => {
  test("ORDERS_DIR unset: unavailable, nothing logged", async (t) => {
    const errors = muteErrors(t);
    delete process.env.ORDERS_DIR;
    assert.deepEqual(await submitOrder(input(completeSelections())), { ok: false, error: "unavailable" });
    assert.equal(errors.mock.callCount(), 0);
    assert.deepEqual(await store.entries(), []);
  });

  test("ORDERS_DIR relative: unavailable, nothing written", async (t) => {
    muteErrors(t);
    process.env.ORDERS_DIR = "orders-relative-test-dir";
    assert.deepEqual(await submitOrder(input(completeSelections())), { ok: false, error: "unavailable" });
    await assert.rejects(stat(path.resolve("orders-relative-test-dir")), { code: "ENOENT" });
  });

  test("ORDERS_DIR doesn't exist: unavailable, and the error is logged on the server", async (t) => {
    const errors = muteErrors(t);
    process.env.ORDERS_DIR = path.join(store.dir, "missing");
    assert.deepEqual(await submitOrder(input(completeSelections())), { ok: false, error: "unavailable" });
    assert.equal(errors.mock.callCount(), 1);
  });

  test("ORDERS_DIR not writable: unavailable, and no partial file is left", async (t) => {
    muteErrors(t);
    const readOnly = path.join(store.dir, "read-only");
    await mkdir(readOnly);
    await chmod(readOnly, 0o500);
    process.env.ORDERS_DIR = readOnly;
    try {
      assert.deepEqual(await submitOrder(input(completeSelections())), { ok: false, error: "unavailable" });
    } finally {
      await chmod(readOnly, 0o700);
      process.env.ORDERS_DIR = store.dir;
    }
    assert.deepEqual(await store.entries(), ["read-only"]);
  });
});

describe("duplicate submissions (behaviour today)", () => {
  test("the same order sent twice is stored twice, under two references", async () => {
    const same = input(example("E5").selections);
    const first = await submitOrder(clone(same));
    const second = await submitOrder(clone(same));
    assert.ok(first.ok && second.ok);
    assert.notEqual(first.orderId, second.orderId);
    assert.deepEqual(await store.files(), [`${first.orderId}.json`, `${second.orderId}.json`].sort());
  });

  test("two concurrent submissions are both stored", async () => {
    const results = await Promise.all([1, 2, 3].map(() => submitOrder(input(completeSelections()))));
    assert.ok(results.every((r) => r.ok));
    assert.equal(new Set(results.map((r) => r.ok && r.orderId)).size, 3);
    assert.equal((await store.files()).length, 3);
  });

  test("createOrder never replaces an existing order with the same id", async () => {
    const result = await submitOrder(input(example("E1").selections));
    assert.ok(result.ok);
    const original = await store.read(result.orderId);
    const copy = { ...(original as OrderRecord), customerName: "Someone Else" };
    await assert.rejects(createOrder(copy), /already exists/);
    assert.deepEqual(await store.read(result.orderId), original);
    assert.deepEqual(await store.entries(), [`${result.orderId}.json`], "no temp file left");
  });

  test("createOrder refuses an id that could name a path", async () => {
    const record = (await store.read((await submitOrderOk()).orderId)) as OrderRecord;
    for (const id of ["../escape", "a/b", "", "x".repeat(65)]) {
      await assert.rejects(createOrder({ ...record, id }), /Invalid order id/);
    }
    await assert.rejects(stat(path.join(path.dirname(store.dir), "escape.json")), { code: "ENOENT" });
  });

  test("a leftover temp file for the same id blocks the write instead of being overwritten", async () => {
    const record = (await store.read((await submitOrderOk()).orderId)) as OrderRecord;
    const id = "00000000-0000-4000-8000-000000000001";
    await writeFile(path.join(store.dir, `.${id}.tmp`), "left over");
    await assert.rejects(createOrder({ ...record, id }), { code: "EEXIST" });
  });
});

function withoutMeasurement(field: keyof typeof measurements) {
  const rest: Partial<Record<keyof typeof measurements, number>> = { ...measurements };
  delete rest[field];
  return rest;
}

async function submitOrderOk() {
  const result = await submitOrder(input(completeSelections()));
  assert.ok(result.ok);
  return result;
}
