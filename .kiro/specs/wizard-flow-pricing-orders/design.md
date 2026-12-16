# Design: wizard flow, pricing and order submission

This design implements `requirements.md`. It builds on code that already exists. Tasks 1–6 and 9
are built (pricing, shared step rules, the order record, the interim store and the `submitOrder`
server action). **Task 7 adds the customer-facing half of the owner-confirmed order-request flow**
(Requirement 12): a customer-details step, a details block and a "SUBMIT ORDER" control on the
summary, and the phone number in the order record. It extends the existing server handling and
doesn't rewrite it. No payment is involved. **Task 10 (§8)** plans the production side the owner has
now approved: Neon PostgreSQL through Prisma, owner and staff accounts, an order status workflow,
Resend email through an outbox, and the Vercel deployment. It is specified here and not built.

## Overview

```mermaid
flowchart LR
  subgraph Client["/design (client)"]
    W[WizardContext<br/>selections + customer details<br/>in memory] --> D[CustomerDetailsStep]
    W --> S[SummaryStep<br/>review + SUBMIT ORDER]
    D -->|parseCustomerDetails| C[(customer.ts)]
    S -->|calculatePrice| P1[(pricing.ts)]
    S -->|selections + customer details| A
  end
  subgraph Server
    A[submitOrder<br/>server action] --> V[parseCompleteSelections<br/>selections.ts]
    A -->|parseCustomerDetails| C2[(customer.ts)]
    A -->|calculatePrice| P2[(pricing.ts)]
    A --> O[createOrder<br/>orders.ts]
    O --> ST[(order store<br/>ORDERS_DIR, interim)]
    T[/admin ticket/] -->|getOrder, admin session| O
  end
  P1 -. same module .- P2
  C -. same module .- C2
```

`pricing.ts`, `selections.ts` and `customer.ts` are plain TypeScript modules with no React and no
server-only code, so the same code runs in the browser bundle and on the server. The browser uses
`customer.ts` only to enable NEXT and mark fields; the server runs it again and is authoritative.

## What already exists (verified against the code)

| Requirement | Existing implementation | Status |
|---|---|---|
| 1 Step order | `designSteps` and `wizardSteps` in `src/config/steps.config.ts`; `measurementSteps` in `src/config/measurements.config.ts`. The order matches requirement 1.1 up to the summary. | Done, except the `customerDetails` step (Task 7.2) |
| 1.4–1.6 Navigation | `next`, `back` and `goTo` in `WizardContext.tsx` use `activeSteps()` and `isStepComplete()` (both now in `src/lib/selections.ts`). | Done |
| 1.7 Screen 25 SUBMIT | `TailorNoteStep` calls `onNext`. | Done |
| 2 Waistcoat | `conditionalSteps.waistcoat = { step: "jacketStyle", option: "threePiece" }`; the `select` reducer clears inactive conditional steps. | Done (client) |
| 3 Pants branch | `conditionalSteps.pantsFabric`; `FabricPicker` with target `pantsFabric`; `effectivePantsFabric()` in `src/lib/selections.ts`. | Done (client) |
| 4 Measurements | 15 `measurementFields`, 13 screens, `parseMeasurement()`, the `saveMeasurements` reducer (all or nothing), thigh `illustrationPending`. | Done |
| 2.4, 3.7, 10 Server validation | `parseSelections()` plus `isCompleteSelections()` / `parseCompleteSelections()` in `src/lib/selections.ts`. | Done (Task 1) |
| 6–8 Pricing | `calculatePrice()` and `formatPrice()` in `src/lib/pricing.ts`; `SummaryStep` shows the total. | Done (Tasks 2–3) |
| 9 Submission (server) | `submitOrder` in `app/design/actions.ts`, `createOrder()` and `OrderRecord` in `src/server/orders.ts`. Customer details: name, email and phone. | Done (Tasks 4–6; phone number added in Task 7.1, approved) |
| 9, 12 Submission (customer-facing) | `CustomerDetailsStep.tsx` (full name, email, phone) before the summary; a CUSTOMER DETAILS block and the SUBMIT ORDER control on `SummaryStep.tsx`, which calls `submitOrder` and shows the approved failure messages; shared rules in `src/lib/customer.ts`. | Done (Tasks 7.1–7.3) |
| 9.9 Confirmation | Page `app/order/[id]/confirmation/page.tsx`, `OrderConfirmation.tsx`, `getOrderReference()` in `src/server/orders.ts`, `proxy.ts` (404); copy in `orderConfirmation` (`src/content/pages.ts`). | Done (Task 8, revised to a refresh-safe route) |
| 13–19 Production storage and operations | Planned in §8: `prisma/` schema and migrations, a Prisma-backed `src/server/orders.ts`, account and session code in `src/server/`, admin dashboard pages, a notification outbox and dispatcher, deployment runbook. Nothing built. | **Task 10.0–10.6** |
| 11 Ticket | `/admin` with `getOrder()`, `SummaryGrid variant="ticket"`, `ticketCopy.codeNotOnFile`. `ProductionOrder` has no pricing or email. | Done; must also exclude the phone (Task 7.1) |

## Components and interfaces

### 1. Shared step rules: `src/lib/selections.ts` (extended)

Today `isStepActive()`, `activeSteps()` and `isStepComplete()` are private to `WizardContext.tsx`,
which is a `"use client"` module. The server needs the same completeness rule, so they move to
`src/lib/selections.ts` unchanged. `WizardContext.tsx` imports them, and its behaviour doesn't change.

```ts
export function isStepActive(step: WizardStepId, selections: WizardSelections): boolean;
export function activeSteps(selections: WizardSelections): WizardStepId[];
export function isStepComplete(step: WizardStepId, selections: WizardSelections, customer?: CustomerDraft): boolean;

/** True when every shown step except the customer details and the summary is complete (requirement 4.6). */
export function isCompleteSelections(selections: WizardSelections): boolean;

/**
 * parseSelections() + isCompleteSelections() + normalisation: drops monogramStyle when
 * monogramText is empty (assumption A4). Returns null if anything is invalid or incomplete.
 */
export function parseCompleteSelections(raw: unknown): WizardSelections | null;
```

`isCompleteSelections` is `activeSteps(s).filter((st) => st !== "summary" && st !== "customerDetails").every((st) => isStepComplete(st, s))`.
For the measurement steps that already means all 15 fields are saved. `parseSelections()` already
enforces the conditional rules (requirements 2.4 and 3.7).

**Task 7.2 change (additive).** `isStepComplete` gets an optional third argument, the customer
draft. For the new `customerDetails` step it returns `customer !== undefined &&
parseCustomerDetails(customer).ok`; without the argument it returns `false`. The server never calls
it for that step, because the details aren't part of the selections and `isCompleteSelections`
skips the step. Every other step behaves exactly as before. `WizardContext` passes its customer
draft, so NEXT on that step follows requirement 12.5.

### 1a. Customer details: `src/lib/customer.ts` (new, Task 7.1)

The one place that decides what valid customer details are, shared by the browser and the server.
`parseCustomerName` and `parseCustomerEmail` move here unchanged from `src/server/orders.ts`
(`orders.ts` and `actions.ts` import them from here), and `parseCustomerPhone` is new.

```ts
export type CustomerField = "name" | "email" | "phone";
export type CustomerDraft = Record<CustomerField, string>;   // what the customer typed
export type CustomerDetails = Record<CustomerField, string>; // validated and normalised

export function parseCustomerName(value: unknown): string | null;   // trimmed, 1-100 characters
export function parseCustomerEmail(value: unknown): string | null;  // trimmed, lower-cased, <= 254, a@b.c
export function parseCustomerPhone(value: unknown): string | null;  // see below

export type CustomerParseResult = { ok: true; value: CustomerDetails } | { ok: false; fields: CustomerField[] };
export function parseCustomerDetails(raw: unknown): CustomerParseResult; // every failing field is listed
```

Phone rule (assumption A8, approved by the owner; Q13 resolved): a string; trimmed; at most 30 characters; matching
`^\+?[0-9 ()-]+$`; and containing 7–15 digits. It is returned trimmed and otherwise as typed. The
limits are constants at the top of the file. `parseCustomerDetails` never throws, whatever the
input, so it is safe for the untrusted server action input.

### 2. Pricing: `src/lib/pricing.ts` (new)

```ts
export class PricingError extends Error {}

/**
 * Total in AED, VAT excluded (spec §7). Pure; amounts come only from config.
 * Throws PricingError if a price-relevant choice is missing or unknown.
 */
export function calculatePrice(selections: WizardSelections): number;

/** "AED 1267.00": currency, space, two decimals, no thousands separator (screen 26). */
export function formatPrice(amount: number): string;
```

Algorithm. Every lookup throws `PricingError` if the id isn't found.

```
family   = fabricFamilies[selections.fabric.family]
swatch   = family.swatches[selections.fabric.swatch]
total    = family.basePrice + swatch.priceDelta
total   += optionSteps.jacketStyle[selections.jacketStyle].priceDelta
if jacketStyle == "threePiece":  total += optionSteps.waistcoat[selections.waistcoat].priceDelta   (required)
else if selections.waistcoat set: throw                                     (stale waistcoat)
if pantsFabricChoice == "yes":   total += pantsSwatch(selections.pantsFabric).priceDelta          (required; family base NOT added)
else if pantsFabricChoice == "no" and pantsFabric set: throw
else if pantsFabricChoice missing: throw
total   += optionSteps.waistband[selections.waistband].priceDelta
total   += optionSteps.cuff[selections.cuff].priceDelta
if (selections.monogramText ?? "") != "": total += monogramStep.priceDelta
return total
```

- Steps with no price term (fit, lapels, vent, pants fit, rise, note, measurements) are not read.
  Their options all have `priceDelta: 0` today. If a non-zero delta is ever added to them, it is
  ignored until the spec formula is changed. That is deliberate: the formula is the spec's, not
  "sum every delta".
- `formatPrice` is `` `${priceCurrency} ${amount.toFixed(2)}` ``, the same format as
  `formatBasePrice` in `fabrics.config.ts`. That function stays as it is; no refactor.
- Amounts are integers (A3), so floating-point rounding can't occur.

#### Worked examples (hand-computed from the current config)

These are the expected results for Prompt 17's tests.

| # | Selections (price-relevant only) | Sum | Total |
|---:|---|---|---:|
| E1 | Base: Polyester Blend / Midnight Navy, 2-Piece, pants NO, Belt Loops, Without cuff, no monogram | 699 + 0 + 0 + 0 + 0 | **699** |
| E2 | +99 swatch and Side Tabs: Wool / Navy Pinstripe, 2-Piece, pants NO, Side Tabs, Without cuff | 799 + 99 + 0 + 59 + 0 | **957** |
| E3 | Different pants fabric: Linen / Ivory, Tuxedo, pants YES Wool / Navy Pinstripe, Belt Loops, Without cuff | 999 + 0 + 299 + 99 + 0 + 0 | **1397** |
| E4 | Monogram: E1 + monogram "AB" (any style) | 699 + 39 | **738** |
| E5 | Screen 26: Velvet / Deep Burgundy, Safari, pants YES Polyester Blend / Midnight Navy, Side Tabs, With cuff | 899 + 0 + 299 + 0 + 59 + 10 | **1267** |
| E6 | Everything: Wool / Navy Prince of Wales Check, 3-Piece, Double-Breasted waistcoat, pants NO, Side Tabs, With cuff, monogram | 799 + 99 + 199 + 29 + 59 + 10 + 39 | **1234** |
| E7 | Pants NO does not repeat the jacket delta: Wool / Navy Pinstripe, 2-Piece, pants NO, Belt Loops, Without | 799 + 99 | **898** |
| E8 | Pants family adds no base: Polyester Blend / Midnight Navy, 2-Piece, pants YES Linen / Ivory, Belt Loops, Without | 699 + 0 + 0 + 0 | **699** |
| E9 | Error: 2-Piece with a waistcoat set | — | `PricingError` |
| E10 | Error: 3-Piece with no waistcoat | — | `PricingError` |

### 3. Summary total: `src/components/wizard/SummaryStep.tsx` (changed)

`PriceBlock` renders `formatPrice(calculatePrice(selections))` in place of
`summaryCopy.pricePlaceholder`. The visible span is no longer `aria-hidden`, and the `sr-only`
placeholder label is removed. The classes, sizes and positions stay the same.
`summaryCopy.pricePlaceholderLabel` is deleted. `summaryCopy.pricePlaceholder` ("AED —") stays as
the fallback below.
If `calculatePrice` throws, the block keeps showing "AED —" so the page doesn't crash (requirement
8.3). NEXT can't reach the summary
with incomplete selections; the exposed but unused `goTo()` could.

### 4. Order record and store: `src/server/orders.ts` (extended)

```ts
export type OrderRecord = {
  schemaVersion: 1;
  id: string;                  // crypto.randomUUID(); matches isOrderId()
  status: "submitted";
  submittedAt: string;         // server time, ISO 8601
  customerName: string;        // trimmed, 1-100 chars
  customerEmail: string;       // trimmed, lower-cased, <= 254 chars
  customerPhone: string;       // required (Task 7.1); trimmed, as typed; parseCustomerPhone()
  selections: WizardSelections; // parseCompleteSelections() output, incl. the 15 measurements
  pricing: { total: number; currency: "AED"; vatIncluded: false };
};

/** Writes a new order. Only the submission action calls this. */
export async function createOrder(record: OrderRecord): Promise<{ status: "notConfigured" } | { status: "ok" }>;
```

- **Interim store.** The interim store writes `<ORDERS_DIR>/<id>.json` atomically: it writes
  `.<id>.tmp`, then renames it. `listOrders()` ignores the `.tmp` file because it reads only `*.json`.
  `createOrder` doesn't require an admin session, because it is the public write path. It is not
  exported from any client-reachable module, and only the server action imports it.
- **Production store (decided, section 8).** The interim store is for development only: Vercel's file
  system is read-only. Neon PostgreSQL through Prisma replaces the internals of `createOrder`,
  `listOrders`, `getOrder` and `getOrderReference`, and their signatures stay the same. Email is sent
  through an outbox (section 8.11).
- **Reading.** `parseOrder()` accepts records with `schemaVersion: 1`. It validates `customerEmail`
  and, from Task 7.1, `customerPhone`, and uses `parseCompleteSelections()`. `ProductionOrder`, the
  type the ticket receives, stays `{ id, customerName, submittedAt, selections }`. `pricing`,
  `customerEmail` and `customerPhone` are dropped while parsing, so they never reach the ticket
  (requirements 11.3 and 12.14).
- **Legacy test files.** Records without `schemaVersion`, and (from Task 7.1) records without
  `customerPhone`, were only ever test fixtures (no order has been submitted through the site; the
  submit control doesn't exist yet). They are rejected as invalid. There is no version bump and no
  migration (assumption A9).

### 5. Submission: `app/design/actions.ts` (new, `"use server"`)

```ts
export type SubmitOrderInput = { selections: unknown; customer: { name: unknown; email: unknown; phone: unknown } };
export type SubmitOrderResult =
  | { ok: true; orderId: string }
  | { ok: false; error: "invalidOrder" | "unavailable" }
  | { ok: false; error: "invalidCustomer"; fields: CustomerField[] }; // Task 7.1: says which fields failed

export async function submitOrder(input: SubmitOrderInput): Promise<SubmitOrderResult>;
```

Built in Task 6 and **extended, not rewritten, in Task 7.1**: the input gains `phone`, the
`invalidCustomer` result gains `fields`, and the validation calls `parseCustomerDetails`.

1. `parseCompleteSelections(input.selections)`. If it returns null, the result is `invalidOrder`.
2. `parseCustomerDetails(input.customer)` (section 1a): name 1–100 characters, a well-formed email
   and a valid phone number, all required. If any fails, the result is `invalidCustomer` with the
   list of failing fields, and nothing is stored. The customer's own values are never echoed back.
3. `total = calculatePrice(selections)`. A `PricingError` gives `invalidOrder`. It can't happen after
   step 1, but it is guarded.
4. Build the `OrderRecord` with `crypto.randomUUID()`, the server's `new Date().toISOString()` and
   the validated customer name, email and phone.
5. `createOrder(record)`. `notConfigured` or a write error gives `unavailable`. Nothing is partially
   written, because of the temp file and rename.
6. Return `{ ok: true, orderId }`. What the client does next is section 6.4 (Task 7.3: send, handle
   results) and 6.5 (Task 8: the confirmation).

Server actions are public endpoints, so every input is treated as untrusted. No price, total or
delta is read from the input. The body is limited by Next's default server-action size limit (1 MB).
Rate limiting is Q12.

### 6. Customer-facing order flow (Requirement 12)

The owner's flow: wizard, then **details**, then **review** (the summary), then **SUBMIT ORDER**.
There is no payment. The screens are built from existing controls and tokens, with no new design
direction. The deck has no screen for them, so their copy comes from the owner. All of it is
approved (below), including the two submission failure messages (Q14 is resolved).

**Approved copy** (owner, in the design's capitals except the subtitle):

| Where | Text |
|---|---|
| Details step title | `YOUR DETAILS` |
| Details step subtitle (sentence case, shown exactly as written) | `Enter your contact information so we can follow up on your suit order.` |
| Field labels | `FULL NAME`, `EMAIL ADDRESS`, `PHONE NUMBER` |
| Summary block caption | `CUSTOMER DETAILS` |
| Submit control | `SUBMIT ORDER` |
| Confirmation title | `ORDER REQUEST RECEIVED` |
| Confirmation message (sentence case, shown exactly as written) | `Thank you. Your suit order request has been received. Our team will contact you to confirm the details.` |
| Confirmation button | `START A NEW DESIGN` |
| Validation message, full name | `ENTER YOUR FULL NAME.` |
| Validation message, email address | `ENTER A VALID EMAIL ADDRESS.` |
| Validation message, phone number | `ENTER A PHONE NUMBER WITH 7 TO 15 DIGITS.` |
| Submission failure, order rejected as incomplete (`invalidOrder`) | `YOUR ORDER IS INCOMPLETE. GO BACK AND CHECK EVERY STEP.` |
| Submission failure, order not sent (`unavailable`, or the request fails) | `WE COULD NOT SEND YOUR ORDER. PLEASE TRY AGAIN.` |

The validation messages and the two failure messages are approved exactly as written. A rejected
customer detail (`invalidCustomer`) shows the approved validation message of each failed field. No
field hints, placeholder text or other copy is added.

**6.1 Wizard state (`WizardContext.tsx`, Task 7.2).** The state becomes
`{ step, selections, customer: CustomerDraft, submittedOrderId?: string }`. The customer draft is
**not** part of `WizardSelections`, so it never reaches `parseSelections()`, pricing or the ticket.
- New actions: `setCustomerField(field, value)` and `markSubmitted(orderId)`. `clearAll` resets the
  draft and the submitted id too.
- The context value exposes `customer`, `setCustomerField`, `submittedOrderId` and
  `markSubmitted`.
- `canGoNext` uses `isStepComplete(currentStep, selections, customer)` (section 1).
- **Submitted state (Task 8).** While `submittedOrderId` is set, the reducer ignores every action
  except `clearAll`, so nothing can edit, move or resubmit the order while the browser is going to
  the confirmation page. `markSubmitted` only sets the id; the page load that follows discards the
  in-memory wizard.
- Details stay in memory only (no storage, cookie or URL). They survive BACK and NEXT because they
  live in the provider.

**6.2 Step order (`steps.config.ts`, Task 7.2).** `wizardSteps` becomes `[...designSteps,
...measurement steps, "customerDetails", "summary"]`, and `WizardStepId` gains `"customerDetails"`.
That makes 28, 29 or 30 shown steps (requirement 1.3). `customerDetailsStep` config holds the field
list (id, label, input type, autocomplete hint, max length) with the labels "FULL NAME", "EMAIL
ADDRESS" and "PHONE NUMBER", the title "YOUR DETAILS", the sentence-case subtitle and the three
approved validation messages (`errors`, one per field). The summary's
caption "CUSTOMER DETAILS" and the label "SUBMIT ORDER" go in `summaryCopy` (`summary.config.ts`),
next to the other summary copy. Prices and validation limits don't live in these configs.

**6.3 `CustomerDetailsStep.tsx` (new, Task 7.2).** Rendered by `Wizard.tsx` for `customerDetails`
with the same props as the other steps (`onNext`, `onBack`, `canGoNext`, `canGoBack`,
`focusTitle`).
- `StepTitle` ("YOUR DETAILS") and `StepNav` as on every step.
- The subtitle sits under the title. It is **sentence case**: it uses the existing `text-body` token
  (regular weight, the style of the measurement instructions), centred, with no uppercase transform
  and no letter-spacing change. It does not use the option-step subtitle style (`text-option`),
  which is uppercase.
- Three pill inputs in the style of the screen 29 profile screen (`DESIGN.md`, "Controls",
  measurement input), each with a visible label, a native `type` (`text`, `email`, `tel`),
  `autoComplete` (`name`, `email`, `tel`) and `maxLength`.
- A field is marked invalid only after the customer has left it (or tried to continue), using
  `parseCustomerDetails` from section 1a. NEXT stays disabled until all three parse. The field's
  approved validation message (table above) then appears under it, linked with `aria-describedby`
  and with `aria-invalid` set, and clears when the field is valid. Each message has a reserved row
  in the screen 29 gap between fields, so showing one doesn't move anything.
- No new tokens, colours or fonts.

**6.4 `SummaryStep.tsx` (Task 7.3).**
- **Review.** A read-only `CustomerBlock` (built with the existing `TextBlock`, like the monogram
  and measurements blocks) shows the three details below the grid, so the customer reviews the
  suit, measurements, tailor note, total and contact details together. Its caption is
  `summaryCopy.customerDetails` = "CUSTOMER DETAILS" (approved). The block is the **last** review
  block, after the measurements. The existing blocks and the price pill don't change.
- **Submit control.** `StepNav` gets an optional `nextLabel` prop (default "NEXT", so every other
  step is unchanged). The summary passes `nextLabel={summaryCopy.submitOrder}` ("SUBMIT ORDER") and
  `showNext`. `StepNav` already sits at the very bottom of the summary, below every review block,
  so the control ends up where the owner approved: at the bottom of the final summary, after the
  customer has reviewed everything, as the standard pill beside BACK (assumption A11). It is enabled
  only when `isCompleteSelections` and `parseCustomerDetails(customer).ok` both hold.
- **Submit.** `useTransition` wraps the call
  `submitOrder({ selections, customer: { name, email, phone } })`. Only those three values are sent,
  never a price. The control is disabled while pending (requirement 9.8).
- **Result.**
  - `ok`: `markSubmitted(orderId)` (Task 8) freezes the wizard, then
    `window.location.replace(orderConfirmationPath(orderId))` loads the confirmation page (section 6.5).
  - `invalidCustomer`: the summary shows the approved validation message of each failed field,
    one line per field, in field order. The customer goes BACK to correct them. Nothing is cleared.
  - `invalidOrder`: the summary shows `YOUR ORDER IS INCOMPLETE. GO BACK AND CHECK EVERY STEP.`
  - `unavailable`, or a thrown error (the request itself failed): the summary shows
    `WE COULD NOT SEND YOUR ORDER. PLEASE TRY AGAIN.`
  - In every failure the selections and details are kept, the control is enabled again and the
    customer can try again. The message appears centred under the buttons (`role="alert"`). The
    wording lives in config: `submitFailureCopy` (`summary.config.ts`) for the two failure
    messages, and `customerDetailsStep.errors` (`steps.config.ts`) for the field messages.

**6.5 Confirmation (Task 8, revised).** A page, `/order/[id]/confirmation`, so a refresh or a reopened
URL still shows the reference.
- **Route.** `app/order/[id]/confirmation/page.tsx` is a server component. It awaits `params`, calls
  `getOrderReference(id)` and renders `OrderConfirmation` with that string, or calls `notFound()`.
  It is `noindex` and sets `instant = false` (Cache Components requires this for a route that blocks
  on a runtime lookup).
- **Lookup.** `getOrderReference(id)` in `src/server/orders.ts` is public, needs no admin session,
  and returns only the id string or `null`. It accepts only a UUID v4 (what `crypto.randomUUID()`
  makes; 122 random bits), then reads and validates the record with the existing `readOrder` and
  `parseOrder`. A missing store, an invalid id or a missing order gives `null`. The order object
  never leaves `orders.ts` through it. Being given an id never authorizes anything else: the admin
  readers still call `requireAdminSession()`. Task 10 replaces the internals of this function with
  the real store, keeping its signature.
- **Real 404.** Under Cache Components the route's shell is prerendered, so the status is 200 before
  the page runs and `notFound()` alone gives a 200 with a not-found body (tested). The root-level
  `proxy.ts` (matcher `/order/:id/confirmation`) calls the same `getOrderReference` and, for `null`,
  rewrites to a path that doesn't exist, which answers 404. A valid reference continues to the
  page. `generateStaticParams` was tried first and does not help for runtime ids.
- **Redirect.** `SummaryStep` navigates only for the server's `ok` result, with `window.location.replace`
  (a full page load, `src/lib/order-paths.ts`): Next keeps a page's state alive after client-side
  navigation, so Back could revive the old wizard. `replace` keeps the summary out of the history.
- **Content.** The approved title, message (sentence case, `text-body`), the reference (`text-subheading`,
  `maroon`, one click selects it, wraps on narrow screens, no label, Q15) and `START A NEW DESIGN`
  (`orderConfirmation` in `src/content/pages.ts`). Nothing else.
- **START A NEW DESIGN.** A plain link to `/design` (`PillLink fullReload`), so the wizard is a new,
  empty page at step 1. It doesn't touch the saved order, and Back or Forward never sends an order,
  because only the summary's `submitOrder` call does.
- **No duplicates.** `SummaryStep`'s guards (disabled while pending, a synchronous in-flight flag)
  and the frozen reducer prevent two sends.
- **Layout.** No reference screen exists, so it reuses the customer details step's title position and
  spacing and the existing controls and tokens. The content fits at 390px. (The site header overflows
  horizontally at 390px on every page; this predates Task 8.)
### 7. Admin ticket (no visual change)

`app/admin/page.tsx` keeps using `getOrder()` and `SummaryGrid`. The only change is in `orders.ts`
parsing (section 4). Authentication (`admin-auth.ts`), the Suspense and `connection()` setup, and
the "CODE NOT ON FILE" fallback stay unchanged. (For database orders in Task 10 the ticket reads the fabric
code and names from the order's stored fabric snapshot; see §8.5. This section describes the interim store.)

### 8. Production storage and operations (Task 10)

This section implements Requirements 13–19. **It is a plan: nothing in it is built yet.** The owner's
finalised decisions are in Requirement 13. Items marked *proposal* are defaults the owner can still
change, and the open questions are in `requirements.md` (Q19, Q21, Q23, Q24, Q29, Q30, Q32–Q35). Nothing here
changes pricing, customer validation, the wizard, `submitOrder`'s signature or results, or the
confirmation page's behaviour. Completed Task 7 and Task 8 work is not reopened.

**8.1 Overview**

```mermaid
flowchart LR
  subgraph Public["Public (no account)"]
    SA[submitOrder<br/>server action<br/>unchanged] --> CO[createOrder<br/>owns the transaction]
    CP[/order/id/confirmation/] --> GR[getOrderReference]
    PX[404 check<br/>mechanism set by the spike] --> GR
  end
  subgraph DB["Neon PostgreSQL, Frankfurt (pooled connection, Prisma)"]
    CO -->|one transaction| T[(orders, customer,<br/>configuration, order_fabrics,<br/>price, status history, audit<br/>+ outbox from 10.5)]
    GR -->|reference column only| T
  end
  subgraph Admin["/admin (signed-in OWNER or STAFF)"]
    AU[auth + sessions<br/>permission checks] --> DASH[order list, detail,<br/>status, notes, ticket]
    AU --> OWN[staff, settings, audit<br/>OWNER only]
    DASH --> T
    OWN --> T
  end
  subgraph Mail["Notifications (Task 10.5)"]
    CO -.after commit, via after().-> D[dispatcher]
    SCH[scheduled retry] --> D
    D -->|claim rows, send| T
    D --> R[Resend]
  end
```

The dotted path and the outbox rows do not exist until Task 10.5. `submitOrder` keeps calling
`createOrder(record)`. The record still carries `pricing.total` in dirhams. The store converts it to
fils, so no caller changes (assumption A13).

**8.2 Technology and placement decisions**

| Area | Decision | Why |
|---|---|---|
| Market and currency | UAE customers; AED | Owner decision. |
| Database | Neon PostgreSQL, production project in **AWS Frankfurt (`aws-eu-central-1`)** | Owner decision. |
| Dev and preview | A **separate Neon project** with its own credentials, initially in the same region | Environment parity; no path from preview to production data. |
| Neon plan | **Launch recommended, subject to the owner's budget approval**; restore history set to up to seven days if the plan allows | Neon's history window is 6 hours on Free, up to 7 days on Launch and up to 30 days on Scale; paid plans default to 1 day, so it must be raised. |
| Functions | Vercel functions in `fra1`, next to the database | Fewer round trips between the function and the database. |
| Region check | Benchmark Frankfurt against Singapore before launch (§8.12) | The distance from UAE users to each region is not the same as the distance to the database. The wizard pages are static and unaffected; submission, the confirmation lookup and the admin pages are what a database region changes. Not assumed, measured. |
| Access | Prisma ORM 7 with `@prisma/adapter-neon`; SQL migrations committed in `prisma/migrations` | Owner decision. Neon's current guide needs Node.js 20.19+, 22.12+ or 24+ and says the config file name differs between 7.x minors. The spike checks both. |
| Connections | `DATABASE_URL`: pooled host (`-pooler`), the only string the deployed app uses. `DATABASE_URL_UNPOOLED`: direct host, for Prisma CLI and the one-time owner bootstrap only, never in a deployed runtime. | Prisma Migrate needs a direct connection. Interactive transactions work through the pooler because each transaction stays on one connection. |
| Auth | Extend `src/server/admin-auth.ts` with individual accounts and database sessions (assumption A15) | Keeps the reviewed scrypt and cookie code. |
| Email | Resend, called from the server only | Owner decision. |
| Scheduling | A protected endpoint called by a scheduler (Q24) | Retries must not depend on a customer request. |
| Tests | `node:test` (built into Node) | Decision in Q29; how it loads this repository's TypeScript is checked in Task 10.0. |

Facts used above come from [Neon's Prisma migrations guide](https://neon.com/docs/guides/prisma-migrations),
[Neon's history window documentation](https://neon.com/docs/postgres/backup-restore/history-window),
[Resend's idempotency keys page](https://resend.com/docs/dashboard/emails/idempotency-keys) and
[Vercel's cron usage and pricing page](https://vercel.com/docs/cron-jobs/usage-and-pricing). Sources were
rephrased. Versions, plans and limits change, so each is rechecked when the task starts.

**8.3 Data model (planned; names are indicative)**

All ids are UUIDs unless noted. All timestamps are UTC. `ON DELETE RESTRICT` on every foreign key.
Tables marked *10.5* are created by Task 10.5's migration, not before.

| Table | Purpose | Columns | Rules |
|---|---|---|---|
| `orders` | One row per submitted request. **Mutable only in** `status`, `status_changed_at`, `version`, `updated_at`. | `id` (PK, the order reference, UUID v4), `status` (enum, default `NEW_REQUEST`), `submitted_at`, `status_changed_at`, `version` (integer, optimistic lock), `dedupe_key` (char 64, HMAC hex), `created_at`, `updated_at` | Status changes only through the transition function (§8.8). Index `(dedupe_key, submitted_at DESC)` for the duplicate check. Holds no personal data. |
| `order_customers` | Snapshot of the customer details | `order_id` (PK, FK), `name` (≤100), `email` (≤254, lower-case), `phone` (≤30) | Immutable. Limits are `customerLimits` in `src/lib/customer.ts`. Index on `email` for support look-ups. Kept apart so erasure or anonymisation (Q23) touches one table. |
| `order_configurations` | Snapshot of the suit and measurements | `order_id` (PK, FK), `schema_version`, `selections` (JSONB: the validated selections with ids, the 15 measurements, monogram text and style id, note), `display` (JSONB: the labels and values of the non-fabric choices, §8.5) | Immutable. Both are validated structurally on write and on read. Fabrics are in `order_fabrics`, not here. |
| `order_fabrics` | Snapshot of the fabric selection, one row for the jacket and one for the pants | `order_id` (FK), `role` (`JACKET` or `PANTS`), `fabric_id` (the family id), `fabric_name`, `fabric_code` (nullable), `swatch_id`, `swatch_label`, `asset_key`, `same_as_jacket` (boolean), `created_at` | PK `(order_id, role)`. Immutable. Copied from the catalogue by the server in the creation transaction. For a NO answer the `PANTS` row copies the jacket row and sets `same_as_jacket`. Index `(fabric_code)` so production can find orders by code. Never read back from config. |
| `order_prices` | Snapshot of the price | `order_id` (PK, FK), `total_fils` (integer), `currency` (`AED`), `vat_included` (boolean, false) | Immutable. `CHECK total_fils > 0` and `currency = 'AED'`. Total only (Q27): `calculatePrice()` returns nothing else. |
| `order_status_history` | Every status the order has had | `id`, `order_id`, `from_status` (null for the first row), `to_status`, `actor_id` (FK to `admin_users`, null = system), `reason` (text, nullable), `created_at` | Append-only. `CHECK (to_status <> 'CANCELLED' OR length(btrim(reason)) BETWEEN 1 AND 500)`. Index `(order_id, created_at)`. |
| `order_notes` | Internal notes | `id`, `order_id`, `author_id`, `body` (limit proposed: 2000), `created_at` | Append-only in v1. Index `(order_id, created_at)`. |
| `admin_users` | Owner and staff accounts | `id`, `email` (unique, lower-case), `name`, `role` (`OWNER`/`STAFF`), `password_hash` (the existing `scrypt:N:r:p:salt:key` format), `is_active`, `must_change_password`, `failed_attempts`, `locked_until`, `totp_secret_enc`, `totp_enabled_at`, `recovery_codes_hash`, `last_login_at`, `password_changed_at`, `created_at`, `created_by` | Never deleted. Unique index on `email`. The two-factor columns are used from 10.3 (method: Q34). |
| `admin_sessions` | Server-side sessions | `id`, `user_id`, `token_hash` (unique), `created_at`, `expires_at` (absolute, +8 h), `last_seen_at` (idle, 30 min), `revoked_at` | Index `user_id` and `expires_at` (cleanup). |
| `audit_events` | Administrative audit trail | `id`, `created_at`, `actor_id` (null = system), `action`, `target_type`, `target_id`, `metadata` (JSONB, no customer details) | Append-only. Indexes `(created_at DESC)`, `(actor_id, created_at)`, `(target_type, target_id, created_at)`. |
| `business_settings` | Owner-editable settings | `key` (PK), `value` (JSONB), `updated_at`, `updated_by` | A fixed list of keys validated in code: business notification recipients and essential business contact details (Q19 for the exact list). Never prices, fabrics or product configuration. |
| `notification_outbox` *(10.5)* | Emails waiting to send | `id`, `order_id`, `kind` (`CUSTOMER_ACK`, `BUSINESS_NEW_ORDER`), `status` (`PENDING`, `SENDING`, `SENT`, `FAILED`), `attempts`, `next_attempt_at`, `locked_until`, `provider_message_id`, `last_error_code`, `created_at`, `sent_at` | **Unique `(order_id, kind)`.** Index `(status, next_attempt_at)`. The customer address is read from `order_customers` and the business recipients from settings at send time. |
| `notification_attempts` *(10.5)* | One row per send attempt | `id`, `outbox_id`, `attempt_number`, `started_at`, `outcome`, `error_code`, `provider_message_id` | Append-only. Unique `(outbox_id, attempt_number)`. No recipient or content. |
| `email_circuit` *(10.5)* | Circuit breaker state | one row: `state` (`CLOSED`, `OPEN`, `HALF_OPEN`), `consecutive_failures`, `opened_at`, `updated_at` | Updated in a transaction by the dispatcher. |
| `rate_limit_events` *(10.5)* | Submission and email counters | `key_hash` (HMAC of IP or email), `scope`, `window_start`, `count` | Unique `(scope, key_hash, window_start)`. Rows older than 48 hours are deleted. Holds no readable IP or email. |

Enums: `OrderStatus` (the nine statuses), `AdminRole`, `NotificationKind`, `NotificationStatus`.

Database guards added in migrations as SQL (Prisma does not model them): a trigger on the snapshot
tables (customer, configuration, fabrics, price), status history, notes, attempts and audit events that rejects `UPDATE` and `DELETE`, and the
`CHECK` constraints above. *Proposal* (10.6): the running application connects with a database role that
has no `DELETE`, `TRUNCATE` or DDL rights on those tables, and a separate role runs migrations.

**8.4 Money.** `calculatePrice()` returns whole dirhams (A3). `toFils(dirhams)` multiplies by 100 and
throws unless the result is a safe integer greater than zero. `fromFils` (for display) divides by 100.
`formatPrice()` is unchanged. The conversion is the only place that knows about fils. For the
established pricing examples in §2 ("Worked examples") the stored values are:

| Example | Total (AED) | `total_fils` |
|---|---:|---:|
| E1 | 699 | 69,900 |
| E2 | 957 | 95,700 |
| E3 | 1397 | 139,700 |
| E4 | 738 | 73,800 |
| E5 | 1267 | 126,700 |
| E6 | 1234 | 123,400 |
| E7 | 898 | 89,800 |
| E8 | 699 | 69,900 |
| E9, E10 | `PricingError` | none: the order is rejected as `invalidOrder` and nothing is stored |

E9 (a 2-Piece with a waistcoat) and E10 (a 3-Piece with no waistcoat) are the repository's **error**
examples. They have no price, so they are tested as rejections, not as snapshots. These figures are the
existing examples multiplied by 100; none is new.

**8.5 Historical snapshots.** The configuration snapshot has two parts, both written at submission and
never updated:

- `selections`: the validated `WizardSelections` (stable option ids, measurements, monogram text, note),
  exactly what `parseCompleteSelections()` returns.
- `display`: a versioned, ordered list of the other things the ticket and dashboard show, built on the server
  from the current config at the moment of submission. Each entry has the step, the option id, the label
  (for example the style caption, the fit label), the value where there is one (for example the monogram text
  and the style name, the tailor note, each measurement with its label and unit), and the asset key of the image
  that was shown. The measurement values are stored as they were validated.

The **fabric snapshot** is stored separately in `order_fabrics` (§8.3), because fabrics carry a code, a name, a
swatch and an image that must survive any catalogue change, and because production needs to look orders up by code.
For the jacket and for the pants, each row holds the fabric id (family id), the fabric code (`null` if none),
the fabric display name, the swatch id, the swatch label and the asset key of the swatch image. A NO answer to a
different pants fabric stores a copy of the jacket row with `same_as_jacket` set. The server copies these values
from the fabric configuration inside the order-creation transaction (§8.6). They are never updated, and
rendering never reads the fabric configuration again.

The detail view and the ticket render fabrics from `order_fabrics` and everything else from `display`, not from
the current catalogue. If a fabric is renamed, removed, given a different code or a different image, the old
order still shows what it showed when it was submitted, including its code. A code that was `null` at
submission stays `null`: that order's ticket shows "CODE NOT ON FILE" even after a code is supplied later (Q36).
This replaces the earlier rule that read the code from config at display time (Requirement 10.4 and assumption A6
for database orders; the interim file store keeps the old behaviour). If an option or image is retired, the stored
label shows, and a missing image shows the label only. Asset files that stored orders reference are kept. Read
validation checks shape and `schema_version` only. The price snapshot is separate and is never rebuilt from
config.

**8.6 Order creation and transaction ownership**

`createOrder(record)` in `src/server/orders.ts` owns the order-creation transaction. `submitOrder`
stays as built: it validates, prices, builds the record and calls `createOrder`, then maps the result. It
does not open a transaction and does not call `after()`, because `createOrder` is the module that knows
what must commit together and what must happen after it. `createOrder` is called inside the server
action's request, so `after()` is valid there (the spike confirms it, §8.15).

To keep the transaction testable, the work is split in two functions inside `orders.ts`:
`insertOrder(tx, record)` (the writes) and `createOrder(record)` (opens the transaction, calls
`insertOrder`, then returns). Tests call `insertOrder` directly, so they need no request context.

*Task 10.2 (core transaction, no email).* In one Prisma interactive transaction `insertOrder` does, in this
order:

1. take a transaction-scoped advisory lock on the fingerprint (`pg_advisory_xact_lock`) and look for an order
   with the same `dedupe_key` inside the window; if one exists, return its reference and write nothing
   (Requirement 14.12);
2. insert `orders` (status `NEW_REQUEST`, `dedupe_key`);
3. insert `order_customers`;
4. insert `order_configurations` (`selections` and `display`);
5. insert the two `order_fabrics` rows (`JACKET` and `PANTS`), with the id, code, name, swatch id, swatch label and
   asset key copied from the fabric configuration on the server;
6. insert `order_prices` (fils);
7. insert the first `order_status_history` row (`null` → `NEW_REQUEST`, actor system, no reason);
8. insert one `audit_events` row (`ORDER_SUBMITTED`, actor system).

A failure anywhere rolls everything back. `createOrder` then returns the existing `{ status: "notConfigured" }`
or throws, which `submitOrder` already turns into `unavailable`. The first history row is written here,
by the system. It does not use the transition function, the dashboard, or any decision from Task 10.4.

*Task 10.5 (extends the same transaction).* `insertOrder` gains one more step inside the same transaction:
insert the two `notification_outbox` rows (`CUSTOMER_ACK`, `BUSINESS_NEW_ORDER`). From then on the order and
both rows commit together or not at all. After `prisma.$transaction` has resolved, which means the commit
succeeded, `createOrder` calls `after(() => dispatchOutbox(reference))`. If the transaction threw, `after()`
is never reached. If the process dies between the commit and the dispatch, the scheduled retry (§8.11) finds the
rows. The duplicate path (step 1) returns before any outbox row is written, so a repeated request sends no
extra email.

**8.7 Public confirmation lookup and the real 404.** `getOrderReference(id)` keeps the UUID v4 check, then
runs one indexed query selecting only the `id` column. It returns the id or `null`. No other column is loaded.
The page shows nothing but the copy and the reference, so a customer cannot tell whether staff have opened the
order.

Today `proxy.ts` calls this lookup so that an unknown reference gets a real HTTP 404 (Cache Components sends
the route's shell with status 200 before the page runs). Whether the Prisma client can run inside `proxy.ts`
is **not assumed**. The spike (§8.15) tests it. If it does not run safely there, database access SHALL NOT be forced
into `proxy.ts`. The alternatives, in order of preference, with their impact:

| Option | What it is | Impact |
|---|---|---|
| A | `proxy.ts` asks a small internal Route Handler (for example `GET /api/order-reference/<id>`) that does the database lookup and answers 204 or 404 with no body; the proxy rewrites to the not-found path on 404 | One extra hop per confirmation request; the handler is an existence check for UUID v4 values only (122 random bits); no new dependency |
| B | `proxy.ts` uses a minimal HTTP-based query to Neon (the serverless driver that `@prisma/adapter-neon` already depends on) for a single `SELECT 1` | Needs approval if it adds a direct dependency; one more database client path |
| C | Drop the proxy and return status 200 with the not-found content and `noindex` for unknown references | Not a real 404; **an owner decision**, and a regression against Requirement 14.8 |

The spike reports which option works, its measured latency, and its effect before the schema work continues.

**8.8 Status workflow**

```mermaid
stateDiagram-v2
  [*] --> NEW_REQUEST: submitted (system)
  NEW_REQUEST --> UNDER_REVIEW
  UNDER_REVIEW --> CUSTOMER_CONTACTED
  CUSTOMER_CONTACTED --> UNDER_REVIEW: needs another look
  CUSTOMER_CONTACTED --> CONFIRMED: accepted
  CONFIRMED --> IN_PRODUCTION
  IN_PRODUCTION --> QUALITY_CHECK
  QUALITY_CHECK --> IN_PRODUCTION: rework
  QUALITY_CHECK --> READY
  READY --> DELIVERED
  NEW_REQUEST --> CANCELLED
  UNDER_REVIEW --> CANCELLED
  CUSTOMER_CONTACTED --> CANCELLED
  CONFIRMED --> CANCELLED
  IN_PRODUCTION --> CANCELLED
  QUALITY_CHECK --> CANCELLED
  READY --> CANCELLED
  DELIVERED --> [*]
  CANCELLED --> [*]
```

The transition table is Requirement 15.4 and lives as data in one module, shared by the server check and
the dashboard's list of offered statuses. `CONFIRMED` is reachable only from `CUSTOMER_CONTACTED`, which is
reachable only from `UNDER_REVIEW`, so no order is accepted without a manual review and customer contact.
`DELIVERED` and `CANCELLED` are terminal.

`changeOrderStatus(orderId, expectedStatus, nextStatus, reason?)` runs one transaction: (1) require the
status permission; (2) reject a `nextStatus` not in the table; (3) if `nextStatus` is `CANCELLED`, require a trimmed
reason of 1 to 500 characters; (4) `UPDATE orders SET status = …, status_changed_at = now(), version = version + 1
WHERE id = … AND status = expectedStatus`; zero rows updated means someone else changed it first, so the
transaction aborts with a "status changed" error and the user sees the current status; (5) insert the history row
with the previous status, the new status, the actor, the time and the reason; (6) insert the audit event. The
database `CHECK` on the history row backs step 3.

**8.9 Authentication and authorization**

| Today (`admin-auth.ts`) | In Task 10 |
|---|---|
| One shared password, `ADMIN_PASSWORD_HASH` | Individual accounts in `admin_users`. The scrypt format, parameters and parser are kept; `hash-admin-password.mjs` is the base of the bootstrap script. |
| Stateless HMAC-signed cookie with an expiry | The cookie holds a random 32-byte token. `admin_sessions.token_hash` stores `HMAC-SHA256(token, ADMIN_SESSION_SECRET)`, so a database leak gives no usable token. |
| `HttpOnly`, `SameSite=Strict`, `Secure` in production, `Path=/admin`, 8 hours | Unchanged settings. **Absolute lifetime eight hours** (`expires_at`) and **idle timeout 30 minutes** (`last_seen_at`, refreshed at most once a minute so reads do not become writes). |
| No revocation | `revoked_at`; sign-out, deactivation, password change and role change revoke the account's sessions. |
| `requireAdminSession()` | `requirePermission(permission)`: loads the session, user and role from the database on every request, rejects inactive users, expired or idle sessions, and users who must change their password (except for the change-password action), then checks the permission map. Returns the acting user for audit rows. |
| 750 ms delay after a failed password | Kept, plus `failed_attempts` and a temporary `locked_until` per account, one generic message and audit rows. Per-IP limits on sign-in come from the abuse protection (Q35). |
| Fails closed without configuration | Kept: without the database or session secret, admin access is disabled. |

Permissions are strings (`orders:read`, `orders:changeStatus`, `orders:addNote`, `staff:manage`,
`settings:manage`, `audit:read`). Viewing contact details and measurements is part of `orders:read` (both roles).
One map assigns them to `OWNER` and `STAFF` (Requirement 16.2). `getOrder`, `listOrders`, every server action and
every dashboard page call `requirePermission` first. Server actions are public endpoints, so each repeats the
check, as `login` does today. Cookies are `SameSite=Strict` and Next's server-action origin check applies; there
are no state-changing GET requests.

*Accounts.* The owner creates staff accounts and deactivates or reactivates them. The owner initiates a reset:
the server generates a one-time temporary password, shows it once on screen, stores only its scrypt hash, sets
`must_change_password`, and revokes the account's sessions. It is never emailed or logged. On the next sign-in the
staff member can only choose a new password; every other action is refused on the server until they do. The last
active `OWNER` cannot be deactivated or demoted (checked in the same transaction as the change).

*Owner two-factor authentication.* Required before production launch. The proposed method is a time-based
one-time password (RFC 6238, an authenticator app) with one-time recovery codes stored as hashes. The TOTP secret
is encrypted at rest with `TOTP_ENCRYPTION_KEY`. In production the sign-in of an `OWNER` without two-factor
enrolment is refused after the password step, and enrolment is the only action allowed. The method, the lost-device
process, and whether `STAFF` also need it are Q34. If a library is wanted instead of `node:crypto`, it needs owner
approval.

*Bootstrap.* `node scripts/create-owner.mjs` (planned name) prompts for an email and reads the password from standard
input, then inserts the first `OWNER` using `DATABASE_URL_UNPOOLED` from the maintainer's own terminal. There are no
default credentials, and nothing is set in a deployed environment.

**8.10 Admin dashboard.** Routes (proposal): `/admin` (list, filter by status, paged), `/admin/orders/[reference]`
(detail), `/admin/staff`, `/admin/settings` and `/admin/audit` (owner only). The existing `/admin?order=<id>`
production ticket keeps working with the same look and the same exclusions (no price, email, phone, monogram or
measurements). `ProductionOrder` gains the stored fabric snapshot and display snapshot as additive fields, and the
ticket renders its fabric tiles, names and codes from them, not from the fabric configuration (Task 10.4).
Pages are dynamic (read after `connection()`), carry `noindex` and
`Cache-Control: private, no-store`, and render nothing about an order in the prerendered shell. Lists use keyset
pagination on `(submitted_at, id)` with the index above. The detail view loads the order, customer, configuration,
price, fabrics, notes, history and (from 10.5) outbox rows, formats the price from fils, renders the fabrics from
`order_fabrics` and the rest of the configuration from `display`, and offers only the next statuses the table allows, with a required reason field for cancellation. Opening
the detail view writes an `ORDER_VIEWED` audit row by default (Q32). Settings are limited to the business
notification recipients and the essential business contact details. Layout and copy are proposed for approval before
building and use existing tokens and components (Q21).

**8.11 Notifications (Task 10.5)**

```mermaid
stateDiagram-v2
  [*] --> PENDING: inserted with the order
  PENDING --> SENDING: claimed (lease)
  SENDING --> SENT: provider accepted
  SENDING --> PENDING: retryable error, backoff
  SENDING --> FAILED: permanent error or attempts exhausted
  SENDING --> PENDING: lease expired (worker crashed)
  PENDING --> PENDING: held by a send limit or an open breaker
  FAILED --> PENDING: re-queued by an OWNER
```

- **Immediate attempt.** After the transaction commits, `createOrder` registers one dispatch with `after()`, which
  runs once the response has been sent, so the customer is never kept waiting for email.
- **Scheduled retries.** A route such as `/api/internal/notifications/dispatch` accepts only requests carrying
  `Authorization: Bearer <CRON_SECRET>` (the scheme Vercel Cron uses) and processes due rows. How often it runs
  depends on the plan (Q24).
- **Claiming.** In one transaction: select due rows (`status = PENDING`, `next_attempt_at <= now()`, or `SENDING`
  with an expired lease) `FOR UPDATE SKIP LOCKED`, set `SENDING` and `locked_until = now() + 5 minutes`. Two workers
  never take the same row.
- **Sending.** Build the message, call Resend with `Idempotency-Key = <outbox id>` (Resend remembers keys for 24
  hours and returns the original result for a repeat). On success write `SENT`, `sent_at` and the provider message
  id. Insert one `notification_attempts` row for every attempt.
- **Backoff (proposal).** Attempts at once, then after 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours, then
  `FAILED` (six attempts in about 8.6 hours, inside Resend's 24-hour key window). Rate limits (429), network errors and
  5xx responses retry. Other 4xx responses (bad sender, invalid address) go straight to `FAILED` with an error code.
- **Global limits.** Before each send the dispatcher counts attempts in the last hour and day (total and per kind)
  and holds the row for the next window if a cap is reached. Held rows are not failed and do not use up attempts.
  The business notification has its own cap so a flood of customer emails cannot hide it. Thresholds: Q35.
- **Circuit breaker.** After a configured number of consecutive provider failures `email_circuit` moves to `OPEN`.
  While open nothing is sent and no attempts are counted. After a cool-down it moves to `HALF_OPEN` and allows one
  probe; success closes it, failure re-opens it. The dashboard shows "sending paused" while it is open, and orders
  are still stored.
- **Residual risk.** If an email is accepted by Resend but the database update fails, the next attempt is
  deduplicated by the key within 24 hours. A row recovered after 24 hours could be sent twice, so the lease and retry
  window are kept short.
- **Content.** English. The customer email holds the order reference and says the request was received; it does not
  say accepted, confirmed or paid. The business email holds the reference, the submission time and
  `${APP_BASE_URL}/admin/orders/<reference>`, which needs a signed-in session and does not sign anyone in. Neither holds
  contact details, measurements, selections or price, and the subject lines hold no personal data. Plain text first;
  any HTML is minimal; no images or tracking. The layout and wording are approved by the owner before they are built
  (Q21).
- **Environments.** `EMAIL_MODE` is `live` only in Production. Elsewhere the sender suppresses the send (logged and
  recorded with a marker) or sends only to an allow-list, so no customer is emailed from preview or development.
- **Visibility.** Failed and held rows appear on the order detail view and as a count on the list. An `OWNER` can
  re-queue a failed one (audited).

*Submission abuse protection (also Task 10.5).* The following run in `submitOrder`'s request before any
database write and without changing its signature: a per-IP and a per-email limit (counters in `rate_limit_events`,
keyed by HMAC of the address, IP taken from the platform's trusted header); bot protection verified on the server
(Q35 chooses the mechanism, and an invisible, header-based one is preferred because a visible challenge needs a new
element on the summary step and a new argument, which needs owner approval); and the duplicate check of §8.6. A
rejected request returns `unavailable`. The limits are configuration values.

**8.12 Deployment and operations**

Environment variables (none begins with `NEXT_PUBLIC_`; all are server-only). The variables marked *Task* are
added by that task.

| Variable | Purpose | Production | Preview | Development | Secret |
|---|---|---|---|---|---|
| `DATABASE_URL` | Pooled Neon connection, the only string the deployed app reads | production project | dev/preview project | dev/preview project | Yes |
| `DATABASE_URL_UNPOOLED` | Direct connection for Prisma CLI and the owner bootstrap. **Never set in a deployed Vercel scope.** | controlled environment only | controlled environment only | local only | Yes |
| `ADMIN_SESSION_SECRET` | Existing; now keys the session-token hash. At least 32 bytes. Changing it signs everyone out. | distinct value | distinct value | local value | Yes |
| `SUBMISSION_FINGERPRINT_SECRET` | Keys the duplicate fingerprint and the rate-limit hashes (Task 10.2 / 10.5) | distinct value | distinct value | local value | Yes |
| `TOTP_ENCRYPTION_KEY` | Encrypts owner two-factor secrets at rest (Task 10.3) | distinct value | distinct value | local value | Yes |
| `RESEND_API_KEY` | Resend sending key (Task 10.5) | production key | test key or unset | unset | Yes |
| `EMAIL_FROM` | Verified sender, for example on `twostitchs.com` (Q21) | set | test sender | unset | No |
| `EMAIL_MODE` | `live`, or `suppress` with an optional allow-list | `live` | `suppress` | `suppress` | No |
| `APP_BASE_URL` | Absolute site URL for links in emails | `https://twostitchs.com` (to confirm) | preview URL | `http://localhost:3000` | No |
| `CRON_SECRET` | Authorises the retry endpoint | set | set | local | Yes |
| Rate and email limit values, duplicate window, bot-protection keys | Abuse protection (Q35) | set | set | set | keys: Yes |
| `ORDERS_DIR` | Interim file store. **Removed** when 10.2 ships | unset | unset | unset | No |
| `ADMIN_PASSWORD_HASH` | Legacy single password. **Removed** when 10.3 ships | unset | unset | unset | Yes |

The business notification recipient(s) are a business setting (Requirement 16.12). Vercel's Production, Preview and
Development scopes, and its sensitive-variable option, are used so a production credential cannot appear in a
preview build. The names above are what the code reads, whichever tool creates the values.

*Region and benchmark.* Production starts in Frankfurt with functions in `fra1`. Before launch, a temporary Neon
project in Singapore (`aws-ap-southeast-1`) and functions in `sin1` are set up with the same schema and seed data.
Both stacks are measured from a UAE network and from the maintainer's location: median and 95th-percentile time for
an order submission, the confirmation lookup, and the admin list and detail pages, over a stated number of runs at
different times of day. The results are recorded in this specification and the owner chooses. The temporary project
is deleted afterwards. No claim about which region is fastest is made until then.

*Privacy.* No part of this design claims that hosting in Frankfurt meets UAE privacy or data-transfer rules. The
legal review (Q23) lists where Neon, Vercel and Resend store and process data and decides what is required. It is a
launch blocker. The design isolates personal data in `order_customers` and the outbox's join to it so that
retention, deletion or anonymisation can be applied to one place.

*Migration procedure.*

1. In development, change `prisma/schema.prisma`, run `prisma migrate dev` against the **development** database
   through the direct connection, and review the generated SQL in the pull request.
2. A migration is **backward compatible** with the code that is live (expand, then contract): add before use,
   remove only after the code stops using it.
3. Apply the migration to the preview database with `prisma migrate deploy`; run the preview checks.
4. Before production, note the time (the restore point) and confirm the history window covers it.
5. Run `prisma migrate deploy` against production from a controlled place (the maintainer's machine or a protected CI
   job holding `DATABASE_URL_UNPOOLED`), **before** promoting the code that needs it. Run `prisma migrate status`.
6. Never run `migrate dev`, `migrate reset` or `db push` against production. A destructive change needs the owner's
   explicit approval and a prior restore test.
7. Builds run `prisma generate` only. They do not apply migrations (a proposal, so a failing build can never
   half-apply one).

*Backups and recovery.* Two layers, both required.
(1) Neon's restore history, on the Launch plan (recommended, subject to the owner's budget approval) set to seven days
if the plan allows. Instant restore works on a root branch and briefly interrupts connections, so the production
database is a root branch. Steps: create a branch from a past timestamp to inspect the data without touching
production; restore or copy the affected rows; if a full restore is needed, restore the root branch to the chosen time.
(2) Independent **encrypted** backups outside Neon: a scheduled `pg_dump` taken over the direct connection from a
controlled environment, encrypted before it is stored, written to storage under a different account, with the key held
by the owner. Destination, schedule, retention and key custody are Q33. A backup is only counted once a restore from
it has been tested. Orders received after a restore point are lost from the database, so reconcile them from the
business email notifications and the Resend log. Outbox rows restored as `PENDING` may resend an email; the 24-hour
idempotency key reduces duplicates. The recovery time and the acceptable data loss are measured in the drill and recorded
for the owner's approval (Q33); no target is promised in advance.

*Logging.* Structured JSON, one entry per event: `order.created`, `order.create_failed`, `order.duplicate_returned`,
`status.changed`, `auth.login_failed`, `rate_limit.rejected`, `notification.attempt`, `notification.failed`,
`email.circuit_opened`, `migration.*`. Fields: event, order reference, outbox id, attempt, error code, duration.
**Never** logged: customer details, email addresses, IP addresses, message content, passwords, tokens, API keys,
connection strings or full request bodies. The existing `console.error` in `submitOrder` stays and is limited to the
error object (it must not print the record).

*Deployment verification (10.6).* Run on a preview deployment, then on production before launch:

1. Environment audit: every variable in the table is set in the right scope; no production credential in Preview or
   Development; `DATABASE_URL_UNPOOLED` is absent from every deployed scope; no secret in the repository or the client
   bundle (search the build output).
2. `prisma migrate status` is clean on the target database; the app starts with the pooled string only.
3. A real order through the wizard stores all rows; the confirmation shows the reference, survives a refresh, and an
   unknown reference is a real 404.
4. Public responses carry no private data (repeat the Task 8 checks).
5. Both roles can do what they may and are refused otherwise, including forged server-action calls, expired and idle
   sessions, and revoked sessions. Owner sign-in without two-factor is refused in production.
6. A test order sends both emails to test inboxes; a forced Resend failure leaves the order intact and the row retries;
   the global cap and the breaker behave as set.
7. The retry endpoint refuses requests without `CRON_SECRET`.
8. The abuse protections of Requirement 19.8 are on and tested.
9. The Frankfurt and Singapore benchmark results are recorded and the owner has chosen the region.
10. A restore drill from Neon's history and from an independent backup both succeed; times are recorded.
11. Next.js is on the latest stable, security-patched 16.x and the Task 7 and Task 8 suites pass on it.
12. The UAE privacy and data-transfer review is complete and its outcome is recorded (Q23). Until then, launch is blocked.

**8.13 Security notes**

- Public submission is the only unauthenticated write, and it causes outbound email to an arbitrary address. Rate
  limits, bot protection, the duplicate check and the global caps with a circuit breaker are launch conditions.
- The order reference is a UUID v4 that identifies an order and carries no personal data. It authorises only the
  confirmation page, which shows only itself.
- Admin pages and actions never trust the browser's idea of the role. Role, active state and password-change state
  come from the database on each request.
- Personal data (names, emails, phones, measurements) exists only in the database and the admin views. It never
  appears in public responses, emails, URLs or logs. Retention and erasure: Q23.
- The admin link in emails requires sign-in and contains only the reference.
- Dependencies to add (approved, Q31): `prisma`, `@prisma/client`, `@prisma/adapter-neon`, `resend`. Pin versions,
  review lockfile changes, and run lint, typecheck, build and the regression suites. Anything else needs approval.

**8.14 Testing**

- **Runner.** `node:test` (Q29). The repository has no test framework today (`package.json` has none, and no
  `*.test.*` file exists). The tests live in a committed `tests/` folder and run with `node --test`. The existing
  source imports with the `@/` alias and without file extensions, which Node does not resolve by itself on the installed
  Node 23.4, so how `node:test` loads this TypeScript (Node's type stripping plus a small import map or loader) is
  settled in Task 10.0. A dev dependency for that purpose needs owner approval.
- **Database.** Integration tests use a **disposable test database** in the development Neon project, never
  production. The test setup refuses to run unless `TEST_DATABASE_URL` is set, differs from `DATABASE_URL` of any
  production scope, and names a database whose name contains `test`. Tests create their own schema state with
  `prisma migrate deploy` and clean up after themselves.
- **Historical catalogue change.** A test stores an order, then changes the catalogue in the test (renames a
  fabric family and a swatch, changes a fabric code, removes the swatch, changes its asset mapping) and proves the
  stored order renders the original names, labels, code and image key in the detail view and the ticket.
- **Pricing examples.** The existing examples in §2 become tests in Task 10.1: E1–E8 totals and their fils, and E9 and
  E10 as `PricingError`.
- **Regression suites.** The Task 7 (152 checks) and Task 8 (60 checks) browser scripts were temporary and have been
  deleted. Task 10.0 rebuilds equivalent checks as committed tests **before** the Next.js upgrade, runs them on the
  current version as the baseline, and reruns them after the upgrade and again in 10.2. The check categories are
  listed in Task 10.0. The counts are a reference, not a promise.
- Each task in `tasks.md` lists its own checks.

**8.15 Technical spike (Task 10.0b)**

Q30 is a prerequisite: no schema or application work starts until the spike's findings are reported and accepted.
It runs on a throwaway Git branch (never merged), uses the development Neon project, writes no real data, and installs
the approved packages there only. It answers five questions:

1. Does Prisma 7 with `@prisma/adapter-neon` run in this project's real Next.js server runtime (a server action and a
   Route Handler) with the pooled string, including an interactive transaction and `pg_advisory_xact_lock`, and with
   what cold-start time and connection use?
2. Does it run in the real `proxy.ts` execution path? If not, which of the alternatives A, B or C in §8.7 gives a real
   404, and what does it cost?
3. Does `after()` run correctly after the response when called from `createOrder` inside the real server-action
   request, with Cache Components enabled, and does it fail safely when called outside a request?
4. Which Prisma 7 config file name, generator output and Node version apply on the installed Node (23.4 locally;
   check Vercel's Node version against the 20.19+ requirement)? Does `prisma migrate deploy` work through the direct
   string and does the app work through the pooled string?
5. Does an unknown or invalid reference still return a real HTTP 404 end to end (HTML and RSC) in the chosen design?

The report lists findings, measured times, the chosen option and any change it forces on this document. If it forces a
decision the owner has not made (for example option C), work stops for that decision.

## Data mapping (order record to spec §6 `Order`)

| Spec §6 field | Order record | Note |
|---|---|---|
| `id` | `id` | UUID |
| `user_id` | `customerName`, `customerEmail`, `customerPhone` | No accounts in v1 (A5). Spec §6 `User` has name and email; the phone number is the owner's addition. |
| `status` | `status` | `submitted` only in v1 |
| `jacket_fabric_swatch_id` | `selections.fabric` `{family, swatch}` | Swatch ids are unique per family |
| `jacket_style_id`, `jacket_fit`, `lapel_thickness`, `lapel_style`, `back_vent` | `selections.jacketStyle`, `jacketFit`, `lapelThickness`, `lapelStyle`, `backVent` | Config option ids |
| `waistcoat_style` (null unless 3-Piece) | `selections.waistcoat` (absent unless `threePiece`) | Requirement 2 |
| `pants_fabric_swatch_id` (null = same as jacket) | `selections.pantsFabricChoice` + `selections.pantsFabric` (absent after NO) | Requirement 3 |
| `pants_fit`, `pants_rise`, `waistband`, `cuff` (bool) | `selections.pantsFit`, `rise`, `waistband`, `cuff` (`"with"` / `"without"`) | `cuff` is an option id, not a bool |
| `monogram_text`, `monogram_style` | `selections.monogramText`, `monogramStyle` | Requirement 5 |
| `tailor_note` | `selections.tailorNote` | |
| `measurement_profile_id` (snapshot) | `selections.measurements` (15 values, copied) | Requirement 4.7 |
| `total_price`, `currency` | `pricing.total`, `pricing.currency`, plus `pricing.vatIncluded: false` | Requirement 7 |
| `created_at`, `submitted_at` | `submittedAt` | No drafts in v1, so both are the same |

## Error handling

| Situation | Behaviour |
|---|---|
| Incomplete or invalid selections sent to `submitOrder` | `invalidOrder`; nothing stored |
| Missing or invalid name, email or phone | `invalidCustomer` with the failing `fields`; nothing stored; the customer corrects the field and retries |
| The server action throws or the network fails (client) | A message is shown; selections and details are kept; the customer can retry |
| Submit after a successful order | The control is disabled, so no second order is created from the same session |
| `ORDERS_DIR` unset, not absolute or not writable | `unavailable`; nothing stored; the wizard keeps the selections |
| `calculatePrice` throws on the summary | Shows "AED —" (only reachable through `goTo()`, which no UI calls) |
| A stored record fails validation | The ticket shows "ORDER NOT FOUND" (unchanged) |
| Double click on submit | The control is disabled while pending; each completed call creates one order |

## Security

- Prices are computed on the server only, from config; client totals are ignored (spec §7).
- `orders.ts` stays `server-only`, and reads still call `requireAdminSession()`.
- Order ids are random UUIDs and pass `isOrderId()` before any file path is built.
- The confirmation shows only the approved copy and the order reference. Contact details and
  measurements never leave the server except on the authenticated ticket, and the ticket doesn't
  show contact details either. The reference is an unguessable UUID v4. The confirmation URL
  exposes only that id, resolved on the server through `getOrderReference()`; an unknown id is a
  404.
- **Customer details are personal data.** They exist in the browser only in memory, travel only in
  the `submitOrder` call, are validated again on the server, and are stored only in the order record
  (file mode 600). They are never in a URL, a log line (the action logs only the store error, not
  the record), the confirmation or the ticket's HTML and RSC payload. Browser validation is a
  convenience; the server doesn't trust it.
- Public submission has no rate limit yet (Q12).

## Testing strategy

- **Prompt 17 (separate prompt).** Unit tests for `calculatePrice()` using examples E1–E10. No test
  runner is installed, so Prompt 17 has to choose one, which adds a dependency it needs approval for.
  This spec adds no tests.
- **Per task.** Run `npx tsc --noEmit -p .`, `npm run lint` and `npm run build`. Then walk the wizard
  in the browser and compare against screens 26 and 27.
- **Submission (task 6).** Call the action from a temporary, uncommitted test route against a
  temporary `ORDERS_DIR`, and delete the route afterwards. Check that the stored record matches
  `OrderRecord`, that a tampered client total has no effect, and that the order appears on `/admin`.
- **Customer details (task 7.1).** With a Node harness on the real modules: `parseCustomerPhone`
  and `parseCustomerDetails` over valid and invalid values (empty, too short or long, letters,
  extra "+", 6 and 16 digits, non-strings); `submitOrder` stores `customerPhone` and rejects each
  missing or invalid field with the right `fields`; nothing is stored on failure; the admin ticket
  HTML and RSC payload contain no email or phone. Old fixtures need `customerPhone` added.
- **Wizard and summary (tasks 7.2 and 7.3).** In a browser: the shown-step counts are 28, 29 and 30;
  NEXT on the details step follows the three fields; details survive BACK and NEXT and aren't in
  storage or the URL; the summary shows the details block and the total; "SUBMIT ORDER" is enabled
  only with complete selections and valid details; a tampered client total is ignored; a double
  click creates one order; a failed submission keeps everything. Compare the new screens with the
  existing ones for spacing and type (they have no reference screenshot).
- **Confirmation (task 8, route).** In a browser against a production build with a temporary
  `ORDERS_DIR` and a second server whose store is unavailable: a successful order navigates to
  `/order/<id>/confirmation` with the stored order's id, the exact copy and button; the same
  page shows after a refresh and after reopening the URL; three rapid clicks create one order;
  invalid, malformed, non-v4 and nonexistent ids give HTTP 404 for HTML and RSC requests; the HTML
  and RSC payload contain the id and none of the name, email, phone, price, selections or
  measurements; a failed submission (store unavailable) stays on `/design` with a message and
  all data kept; Back and Forward do not send an order; START A NEW DESIGN opens an empty wizard at
  step 1 and leaves the stored file unchanged. The admin ticket and list still show no contact details.
