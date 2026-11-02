import "server-only";

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { WizardSelections } from "@/src/components/wizard/WizardContext";
import { parseCompleteSelections } from "@/src/lib/selections";
import { requireAdminSession } from "./admin-auth";

// Submitted orders for the admin production ticket (data access layer). Every read checks the
// admin session itself, so no caller can get order data without one.
//
// INTERIM STORE: no database exists yet. Orders are JSON files (OrderRecord, one "<order id>.json"
// per order, outside public/) in the directory named by the ORDERS_DIR server environment variable.
// Replace this module's internals with the real store when it is decided; the exported functions
// stay the same.

/**
 * A submitted order as stored (spec section 6, mapped in .kiro/specs/wizard-flow-pricing-orders/
 * design.md, "Data mapping"). The selections are a copy taken at submission time, including the
 * 15 measurements; the total was computed on the server by calculatePrice().
 */
export type OrderRecord = {
  schemaVersion: 1;
  id: string;
  status: "submitted";
  /** Server time, ISO 8601. */
  submittedAt: string;
  customerName: string;
  customerEmail: string;
  selections: WizardSelections;
  pricing: { total: number; currency: "AED"; vatIncluded: false };
};

/**
 * What the production ticket receives. It deliberately has no pricing and no contact details,
 * so neither can reach the ticket page.
 */
export type ProductionOrder = {
  id: string;
  customerName: string;
  submittedAt: string;
  selections: WizardSelections;
};

/** Customer name: trimmed, 1-100 characters. */
export function parseCustomerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 100 ? name : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Customer email: trimmed and lower-cased, at most 254 characters, of the form a@b.c. */
export function parseCustomerEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

export type OrderSummary = Pick<ProductionOrder, "id" | "customerName" | "submittedAt">;

export type OrderStoreResult<T> = { status: "notConfigured" } | { status: "ok"; data: T };

const ORDER_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** True for ids that can name an order file (letters, digits, "-" and "_"; no paths). */
export function isOrderId(value: unknown): value is string {
  return typeof value === "string" && ORDER_ID.test(value);
}

function ordersDir(): string | null {
  const dir = process.env.ORDERS_DIR;
  return dir && path.isAbsolute(dir) ? dir : null;
}

/**
 * Validates one stored order record (schemaVersion 1). Anything malformed or incomplete is
 * rejected as a whole. Pricing and the email are checked but not returned: the ticket never
 * receives them.
 */
function parseOrder(id: string, raw: unknown): ProductionOrder | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== 1 || r.id !== id || r.status !== "submitted") return null;
  if (typeof r.submittedAt !== "string" || Number.isNaN(Date.parse(r.submittedAt))) return null;
  const customerName = parseCustomerName(r.customerName);
  if (!customerName || !parseCustomerEmail(r.customerEmail)) return null;
  if (!isStoredPricing(r.pricing)) return null;
  const selections = parseCompleteSelections(r.selections);
  if (!selections) return null;
  return { id, customerName, submittedAt: r.submittedAt, selections };
}

function isStoredPricing(value: unknown): value is OrderRecord["pricing"] {
  if (typeof value !== "object" || value === null) return false;
  const { total, currency, vatIncluded } = value as Record<string, unknown>;
  return typeof total === "number" && Number.isFinite(total) && total > 0 && currency === "AED" && vatIncluded === false;
}

async function readOrder(dir: string, id: string): Promise<ProductionOrder | null> {
  try {
    const text = await readFile(path.join(dir, `${id}.json`), "utf8");
    return parseOrder(id, JSON.parse(text));
  } catch {
    return null;
  }
}

/** Every valid stored order, newest first. */
export async function listOrders(): Promise<OrderStoreResult<OrderSummary[]>> {
  await requireAdminSession();
  const dir = ordersDir();
  if (!dir) return { status: "notConfigured" };
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    return { status: "notConfigured" };
  }
  const ids = files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).filter(isOrderId);
  const orders = (await Promise.all(ids.map((id) => readOrder(dir, id)))).filter((o): o is ProductionOrder => o !== null);
  orders.sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  return { status: "ok", data: orders.map(({ id, customerName, submittedAt }) => ({ id, customerName, submittedAt })) };
}

/** One order by id, or null if it doesn't exist or is invalid. */
export async function getOrder(id: string): Promise<OrderStoreResult<ProductionOrder | null>> {
  await requireAdminSession();
  const dir = ordersDir();
  if (!dir) return { status: "notConfigured" };
  return { status: "ok", data: isOrderId(id) ? await readOrder(dir, id) : null };
}
