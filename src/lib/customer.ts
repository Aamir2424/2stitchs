// What valid customer details are (requirement 12; .kiro/specs/wizard-flow-pricing-orders/
// design.md section 1a). Plain functions with no React and no server-only code, so the browser
// (to enable NEXT and mark a field) and the server (the authority, in submitOrder) use the same
// rules. Every function accepts untrusted input and never throws.

/** The three required details, all of them. No other contact field is collected. */
export type CustomerField = "name" | "email" | "phone";

/** What the customer typed, before validation. */
export type CustomerDraft = Record<CustomerField, string>;

/** Validated and normalised details, as stored in the order. */
export type CustomerDetails = Record<CustomerField, string>;

const NAME_MAX = 100;
const EMAIL_MAX = 254;
/** Longest phone text, counting spaces, hyphens, parentheses and the "+". */
const PHONE_MAX = 30;
/** The longest text each field accepts, so a form's maxLength never disagrees with the rules below. */
export const customerLimits = { name: NAME_MAX, email: EMAIL_MAX, phone: PHONE_MAX } as const satisfies Record<CustomerField, number>;

/** International maximum (E.164) and a practical minimum; no country restriction. */
const PHONE_DIGITS = { min: 7, max: 15 } as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Digits, spaces, hyphens and parentheses, with at most one "+" and only at the start. */
const PHONE = /^\+?[0-9 ()-]+$/;

/** Full name: trimmed, 1-100 characters. */
export function parseCustomerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

/** Email address: trimmed and lower-cased, at most 254 characters, of the form a@b.c. */
export function parseCustomerEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= EMAIL_MAX && EMAIL.test(email) ? email : null;
}

/**
 * Phone number: trimmed, at most 30 characters, made of digits, spaces, hyphens and parentheses
 * with an optional leading "+", and containing 7-15 digits. Returned trimmed and otherwise as
 * typed (no reformatting). Any country is accepted.
 */
export function parseCustomerPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const phone = value.trim();
  if (phone.length > PHONE_MAX || !PHONE.test(phone)) return null;
  const digits = phone.replace(/\D/g, "").length;
  return digits >= PHONE_DIGITS.min && digits <= PHONE_DIGITS.max ? phone : null;
}

export type CustomerParseResult = { ok: true; value: CustomerDetails } | { ok: false; fields: CustomerField[] };

/**
 * Checks all three details. On failure it lists every failing field, in the order name, email,
 * phone, so a form can mark them all. Anything that isn't an object fails all three.
 */
export function parseCustomerDetails(raw: unknown): CustomerParseResult {
  const source = typeof raw === "object" && raw !== null ? (raw as Partial<Record<CustomerField, unknown>>) : {};
  const name = parseCustomerName(source.name);
  const email = parseCustomerEmail(source.email);
  const phone = parseCustomerPhone(source.phone);
  if (name !== null && email !== null && phone !== null) return { ok: true, value: { name, email, phone } };
  const fields: CustomerField[] = [];
  if (name === null) fields.push("name");
  if (email === null) fields.push("email");
  if (phone === null) fields.push("phone");
  return { ok: false, fields };
}
