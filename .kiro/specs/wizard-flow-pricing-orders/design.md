# Design: wizard flow, pricing and order submission

This design implements `requirements.md`. It builds on code that already exists. Tasks 1–6 and 9
are built (pricing, shared step rules, the order record, the interim store and the `submitOrder`
server action). **Task 7 adds the customer-facing half of the owner-confirmed order-request flow**
(Requirement 12): a customer-details step, a details block and a "SUBMIT ORDER" control on the
summary, and the phone number in the order record. It extends the existing server handling and
doesn't rewrite it. No payment is involved.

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
- **Production store (open, Q3).** The interim store is for development only: Vercel's file system is
  read-only. The production store or notification (database, email or WhatsApp) replaces the
  internals of `createOrder`, `listOrders` and `getOrder`, and their signatures stay the same.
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
the "CODE NOT ON FILE" fallback stay unchanged.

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
