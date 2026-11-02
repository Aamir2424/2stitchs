"use server";

import { randomUUID } from "node:crypto";
import { priceCurrency } from "@/src/config/steps.config";
import { calculatePrice, PricingError } from "@/src/lib/pricing";
import { parseCompleteSelections } from "@/src/lib/selections";
import { createOrder, parseCustomerEmail, parseCustomerName, type OrderRecord } from "@/src/server/orders";

// Order submission (spec section 7; .kiro/specs/wizard-flow-pricing-orders/design.md section 5).
// A server action is a public endpoint, so every input is untrusted. The client sends only the
// selections and the customer details; any price, total or delta it sends is ignored, and the
// total is computed here with the same calculatePrice() the summary uses.

export type SubmitOrderInput = { selections: unknown; customer: { name: unknown; email: unknown } };

export type SubmitOrderResult =
  | { ok: true; orderId: string }
  | { ok: false; error: "invalidOrder" | "invalidCustomer" | "unavailable" };

export async function submitOrder(input: SubmitOrderInput): Promise<SubmitOrderResult> {
  const raw = typeof input === "object" && input !== null ? (input as Partial<SubmitOrderInput>) : {};

  const selections = parseCompleteSelections(raw.selections);
  if (!selections) return { ok: false, error: "invalidOrder" };

  const customer = typeof raw.customer === "object" && raw.customer !== null ? raw.customer : { name: undefined, email: undefined };
  const customerName = parseCustomerName(customer.name);
  const customerEmail = parseCustomerEmail(customer.email);
  if (!customerName || !customerEmail) return { ok: false, error: "invalidCustomer" };

  let total: number;
  try {
    total = calculatePrice(selections);
  } catch (error) {
    if (error instanceof PricingError) return { ok: false, error: "invalidOrder" };
    throw error;
  }

  const record: OrderRecord = {
    schemaVersion: 1,
    id: randomUUID(),
    status: "submitted",
    submittedAt: new Date().toISOString(),
    customerName,
    customerEmail,
    selections,
    pricing: { total, currency: priceCurrency, vatIncluded: false },
  };

  try {
    const stored = await createOrder(record);
    if (stored.status === "notConfigured") return { ok: false, error: "unavailable" };
  } catch (error) {
    console.error("submitOrder: could not store the order", error);
    return { ok: false, error: "unavailable" };
  }
  return { ok: true, orderId: record.id };
}
