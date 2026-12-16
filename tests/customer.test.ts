// Customer details validation (src/lib/customer.ts; requirement 12): the shared rules the details step
// and submitOrder both use, the limits 100 / 254 / 30, and the approved field copy.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { customerDetailsStep } from "@/src/config/steps.config";
import {
  customerLimits,
  parseCustomerDetails,
  parseCustomerEmail,
  parseCustomerName,
  parseCustomerPhone,
} from "@/src/lib/customer";
import { isStepComplete } from "@/src/lib/selections";
import { completeSelections, storedCustomer, validCustomer } from "./helpers/fixtures";

const notStrings = [undefined, null, 42, true, {}, [], ["a"]];

describe("full name", () => {
  test("trimmed, 1 to 100 characters", () => {
    assert.equal(parseCustomerName("  Test Customer  "), "Test Customer");
    assert.equal(parseCustomerName("A"), "A");
    assert.equal(parseCustomerName("x".repeat(100)), "x".repeat(100));
    assert.equal(parseCustomerName(` ${"x".repeat(100)} `), "x".repeat(100), "the limit applies after trimming");
  });

  test("rejects empty, blank, over 100 characters and non-strings", () => {
    for (const value of ["", "   ", "\t\n", "x".repeat(101), ...notStrings]) {
      assert.equal(parseCustomerName(value), null, JSON.stringify(value));
    }
  });
});

describe("email address", () => {
  test("trimmed and lower-cased", () => {
    assert.equal(parseCustomerEmail("  Test.Customer@Example.COM "), "test.customer@example.com");
    assert.equal(parseCustomerEmail("a@b.co"), "a@b.co");
  });

  test("at most 254 characters", () => {
    const at254 = `${"a".repeat(64)}@${"b".repeat(185)}.com`;
    assert.equal(at254.length, 254);
    assert.equal(parseCustomerEmail(at254), at254);
    assert.equal(parseCustomerEmail(`a${at254}`), null);
  });

  test("rejects addresses not of the form a@b.c, and non-strings", () => {
    for (const value of ["", "plain", "a@b", "@b.co", "a@.co", "a b@c.co", "a@b c.co", "a@@b.co", "a@b.co x", ...notStrings]) {
      assert.equal(parseCustomerEmail(value), null, JSON.stringify(value));
    }
  });
});

describe("phone number", () => {
  test("trimmed, otherwise kept as typed, any country", () => {
    assert.equal(parseCustomerPhone(" +971 50 000 0000 "), "+971 50 000 0000");
    assert.equal(parseCustomerPhone("(050) 000-0000"), "(050) 000-0000");
    assert.equal(parseCustomerPhone("+44 20 0000 0000"), "+44 20 0000 0000");
  });

  test("7 to 15 digits", () => {
    assert.equal(parseCustomerPhone("1234567"), "1234567");
    assert.equal(parseCustomerPhone("123456789012345"), "123456789012345");
    assert.equal(parseCustomerPhone("123456"), null);
    assert.equal(parseCustomerPhone("1234567890123456"), null);
  });

  test("at most 30 characters, counting spaces and punctuation", () => {
    const at30 = "+1 (2) 3-4 5 6 7 8 9 0 1 2 3 4";
    assert.equal(at30.length, 30);
    assert.equal(parseCustomerPhone(at30), at30);
    assert.equal(parseCustomerPhone(`${at30}5`), null, "31 characters, 15 digits");
  });

  test("a '+' only at the start, and no letters or other symbols", () => {
    for (const value of ["971+500000000", "++971500000000", "+971.500.000.000", "0500000000 ext 1", "05000O0000", "", ...notStrings]) {
      assert.equal(parseCustomerPhone(value), null, JSON.stringify(value));
    }
  });
});

describe("parseCustomerDetails", () => {
  test("valid details are normalised", () => {
    assert.deepEqual(parseCustomerDetails(validCustomer), { ok: true, value: storedCustomer });
  });

  test("lists every failing field, in the order name, email, phone", () => {
    assert.deepEqual(parseCustomerDetails({ name: "", email: "bad", phone: "1" }), { ok: false, fields: ["name", "email", "phone"] });
    assert.deepEqual(parseCustomerDetails({ ...validCustomer, phone: "12" }), { ok: false, fields: ["phone"] });
    assert.deepEqual(parseCustomerDetails({ ...validCustomer, email: "x" }), { ok: false, fields: ["email"] });
  });

  test("anything that isn't an object fails all three", () => {
    for (const value of [undefined, null, "text", 1]) {
      assert.deepEqual(parseCustomerDetails(value), { ok: false, fields: ["name", "email", "phone"] });
    }
  });

  test("the limits the form uses match the rules", () => {
    assert.deepEqual(customerLimits, { name: 100, email: 254, phone: 30 });
  });
});

describe("customer details step", () => {
  test("approved labels and messages (requirement 12.5)", () => {
    assert.equal(customerDetailsStep.title, "YOUR DETAILS");
    assert.equal(customerDetailsStep.subtitle, "Enter your contact information so we can follow up on your suit order.");
    assert.deepEqual(
      customerDetailsStep.fields.map((f) => f.label),
      ["FULL NAME", "EMAIL ADDRESS", "PHONE NUMBER"],
    );
    assert.deepEqual(customerDetailsStep.errors, {
      name: "ENTER YOUR FULL NAME.",
      email: "ENTER A VALID EMAIL ADDRESS.",
      phone: "ENTER A PHONE NUMBER WITH 7 TO 15 DIGITS.",
    });
  });

  test("the step is complete only with three valid details", () => {
    const selections = completeSelections();
    assert.equal(isStepComplete("customerDetails", selections, validCustomer), true);
    assert.equal(isStepComplete("customerDetails", selections, { ...validCustomer, phone: "" }), false);
    assert.equal(isStepComplete("customerDetails", selections), false);
  });
});
