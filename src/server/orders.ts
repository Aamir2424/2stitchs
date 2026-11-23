import "server-only";

import { access, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { WizardSelections } from "@/src/components/wizard/WizardContext";
import { parseCustomerEmail, parseCustomerName, parseCustomerPhone } from "@/src/lib/customer";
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
  /** Required. Trimmed and otherwise as typed (parseCustomerPhone). */
  customerPhone: string;
  selections: WizardSelections;
  pricing: { total: number; currency: "AED"; vatIncluded: false };
};

/**
 * What the production ticket receives. It deliberately has no pricing, email or phone number,
 * so none of them can reach the ticket page.
 */
export type ProductionOrder = {
  id: string;
  customerName: string;
  submittedAt: string;
  selections: WizardSelections;
};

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
 * rejected as a whole (a record without a valid phone number is invalid). Pricing, the email and
 * the phone number are checked but not returned: the ticket never receives them.
 */
function parseOrder(id: string, raw: unknown): ProductionOrder | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== 1 || r.id !== id || r.status !== "submitted") return null;
  if (typeof r.submittedAt !== "string" || Number.isNaN(Date.parse(r.submittedAt))) return null;
  const customerName = parseCustomerName(r.customerName);
  if (!customerName || !parseCustomerEmail(r.customerEmail) || !parseCustomerPhone(r.customerPhone)) return null;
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

/**
 * Order references are the random UUIDs (version 4) that the submission action creates with
 * crypto.randomUUID(): 122 random bits, so one can't be guessed or counted up to. The public
 * confirmation lookup accepts nothing else, so it can't be used to probe for other ids.
 */
const ORDER_REFERENCE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * PUBLIC lookup for the order confirmation page (/order/[id]/confirmation). It needs no admin
 * session, so it returns the least possible: the reference itself, when a valid stored order has
 * that reference, and null otherwise (not a reference, no such order, an invalid record, or no
 * store configured). The order is read here only to prove it exists; nothing from it leaves this
 * function. Being given an id is never authorization to see an order: the admin readers above stay
 * behind requireAdminSession().
 */
export async function getOrderReference(id: unknown): Promise<string | null> {
  if (typeof id !== "string" || !ORDER_REFERENCE.test(id)) return null;
  const dir = ordersDir();
  if (!dir) return null;
  const order = await readOrder(dir, id);
  return order ? order.id : null;
}

/**
 * Stores a new order. Only the order-submission action calls this. It needs no admin session:
 * it is the public write path, and this module is server-only. The record is written to a hidden
 * temp file and renamed into place, so a reader never sees a half-written order. An existing order
 * with the same id is never replaced (ids are random UUIDs, so this is only a guard). Returns
 * notConfigured if ORDERS_DIR is unset or not absolute; throws if the write fails.
 *
 * DEVELOPMENT ONLY: Vercel's file system is read-only, so production needs the store decided in
 * open question Q3 (.kiro/specs/wizard-flow-pricing-orders/requirements.md).
 */
export async function createOrder(record: OrderRecord): Promise<{ status: "notConfigured" } | { status: "ok" }> {
  const dir = ordersDir();
  if (!dir) return { status: "notConfigured" };
  if (!isOrderId(record.id)) throw new Error("Invalid order id.");
  const finalPath = path.join(dir, `${record.id}.json`);
  const tempPath = path.join(dir, `.${record.id}.tmp`);
  try {
    await writeFile(tempPath, JSON.stringify(record, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
    await access(finalPath).then(
      () => {
        throw new Error("Order id already exists.");
      },
      () => undefined,
    );
    await rename(tempPath, finalPath);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
  return { status: "ok" };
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
