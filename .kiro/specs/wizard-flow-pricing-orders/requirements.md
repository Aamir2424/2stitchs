# Requirements: wizard flow, pricing and order submission

## Introduction

This spec wires the existing 2Stitchs screens (Prompts 6–14) into one orderable flow:

- the complete wizard step order,
- the waistcoat condition and the pants-fabric branch,
- the 15 measurement fields,
- one shared `calculatePrice()` used on client and server,
- collecting the customer's details and submitting the order, and the data it must contain,
- the data the admin production ticket needs.

It is the plan for Prompt 16. It does not change any visual design of the existing screens.

**Confirmed customer order flow (owner decision, Task 7).** This is an **order-request workflow, not
an online payment checkout**:

1. The customer completes the suit customization wizard.
2. The customer enters full name, email address and phone number (all required).
3. The customer reviews the completed suit configuration, measurements, price and order details.
4. The customer clicks "Submit Order" (shown as "SUBMIT ORDER", at the bottom of the final summary).
5. The server validates and saves the order: customer details, suit selections, measurements and the
   price it calculated itself.

No payment is processed. Requirement 12 specifies this flow. After the server has stored the order,
the customer sees an owner-approved confirmation (Requirement 9.9). Where orders are stored and how
the business is told were decided for Task 10 (Requirements 13–19).

**Production storage and business operations (Task 10).** The owner approved the production
decisions listed in Requirement 13: Neon PostgreSQL through Prisma on Vercel, Resend email, owner and
staff accounts with roles, and a manual review of every request. Requirements 13–19 specify them.
They replace the interim file store and the single-password admin, and they change nothing in the
customer flow, the validation or the pricing of Requirements 1–12.

### Sources and precedence

| Source | Used for |
|---|---|
| `suit-website-mvp-spec.md` §4 (step machine), §6 (data model), §7 (pricing engine) | Flow, data and the pricing formula. Source of truth. |
| `asset-manifest.md`, "Spec conflicts and how they are resolved" | Conflict resolutions. It also states that the spec "stays the source of truth for flow, data model and pricing". |
| `asset-manifest.md`, "Requires external confirmation" and "Still-open product decisions" | Items that must not be invented. |
| `src/config/*.ts`, `src/components/wizard/WizardContext.tsx`, `src/lib/selections.ts`, `src/server/orders.ts` | The existing configuration and state structure this spec must agree with. |
| `prompt.md` (titled "PROMPTS.md (v3)"; there is no file named `PROMPTS.md`) | Prompt 15–17 scope. |

### Constraints

- No visual changes to existing screens. Every screen keeps its current layout. The summary's price
  pill changes only its text, from the placeholder "AED —" to the calculated total (done). The only
  additions are the customer-details step, a customer-details block on the summary and the submit
  control (Requirement 12). They are built from existing controls and tokens, with no new design
  tokens and no new design direction (steering file). Their copy is approved (Requirement 12.3,
  12.5, 12.8, 12.9, 12.11), including the three field validation messages and the two submission
  failure messages. No copy for these screens is still open (Q14 is resolved).
- No payment processing, payment fields or payment copy anywhere (Requirement 12.1).
- The confirmation uses only the owner-approved copy (Requirement 9.9). No other confirmation copy,
  promise or order status is added.
- Prices live only in config and are summed only by `calculatePrice()`.
- No invented prices, fabric codes, customer data or business rules. Anything the sources don't
  settle is listed under [Open questions](#open-questions).
- No Wool & Cashmere. Fabric codes stay `null` and the ticket shows "CODE NOT ON FILE".
- The order store sits behind an interface. Until Task 10 is built, the interim file store
  (`ORDERS_DIR`) is used for development only. Task 10 replaces its internals with Neon PostgreSQL
  (Requirement 13). The "no database yet" line in the steering file predates the owner's approval.
- Task 10 changes no pricing, customer validation, wizard behaviour or confirmation behaviour
  (Requirements 1–12). It adds no payment processing.

## Glossary

| Term | Meaning |
|---|---|
| Selections | The `WizardSelections` object in `WizardContext.tsx`: one field per answered step, plus `monogramText`, `monogramStyle`, `tailorNote` and `measurements`. |
| Step id | An entry of `wizardSteps` in `src/config/steps.config.ts`. |
| Shown step | A step that is active for the current selections (see `conditionalSteps`). |
| Complete selections | Selections in which every shown design and measurement step is complete (Requirement 4.6). It doesn't include the customer details or the summary. |
| Customer details | Full name, email address and phone number (Requirement 12). Held in wizard state next to the selections, not inside them. |
| Order request | The submitted order: a request to 2Stitchs to make the suit. No payment is taken (Requirement 12.1). |
| Order record | What is stored when an order is submitted (Requirement 10). |
| Production ticket | The admin view of an order record at `/admin?order=<id>` (screen 27). |
| Order reference | The permanent, unique id of an order. It is the id in `/order/[id]/confirmation` and in emails (Requirement 14.4). |
| Fils | The minor unit of the dirham: 100 fils = 1 AED. Prices are stored as whole fils (Requirement 13.3). |
| Snapshot | The customer, configuration and price records copied at submission. The application never changes them afterwards (Requirement 13.4). |
| OWNER, STAFF | The two admin roles (Requirement 16.2). |
| Outbox | The table of emails waiting to be sent, written in the same transaction as the order (Requirement 18.3). |
| Display snapshot | The labels, values and image keys of an order's selections, stored with it so the order renders without the current catalogue (Requirement 13.12). |
| Fabric snapshot | For the jacket and the pants: fabric id, fabric code, fabric name, swatch id, swatch label and image key, copied into the order at submission and never changed (Requirement 13.12). |
| Fingerprint | A keyed hash of the normalised email and the selections, used to recognise a repeated submission (Requirement 14.12). |
| Pooled / direct connection | Neon's pooler (PgBouncer) endpoint used by the running application, and the unpooled endpoint used for migrations (Requirement 13.9). |

---

## Requirement 1: Wizard step order

**User story:** As a customer, I want the wizard to ask one thing per screen in a fixed order, so that I
design the suit before I enter my measurements.

### Acceptance criteria

1. The wizard SHALL present steps in this order (spec §4.1 and §4.2):

   | # | Step id | Spec step | Screen |
   |---:|---|---|---|
   | 1 | `fabric` (family and swatch on one screen) | 1–2 | 05–12 |
   | 2 | `jacketStyle` | 3 | 13 |
   | 3 | `jacketFit` | 4 | 14 |
   | 4 | `lapelThickness` | 5 | 15 |
   | 5 | `lapelStyle` | 6 | 16 |
   | 6 | `waistcoat` (only with 3-Piece, Requirement 2) | 7 | 17 |
   | 7 | `backVent` | 8 | 18 |
   | 8 | `pantsFabricChoice` | 9 | 19 |
   | 9 | `pantsFabric` (only after YES, Requirement 3) | 9 (re-runs 1–2) | 05–12 |
   | 10 | `pantsFit` | 10 | 20 |
   | 11 | `rise` | 11 | 21 |
   | 12 | `waistband` | 12 | 22 |
   | 13 | `cuff` | 13 | 23 |
   | 14 | `monogram` | 14 | 24 |
   | 15 | `tailorNote` | 15 | 25 |
   | 16 | `measurementProfile` (height, weight, age) | 16 | 29 |
   | 17–28 | `measureShoulderWidth`, `measureSleeveLength`, `measureStomach`, `measureLegLength`, `measurePantsWaist`, `measureHips`, `measureThigh`, `measureNeck`, `measureBodyLength`, `measureBicep`, `measureRise`, `measureWrist` | 16 | 30–41 |
   | 29 | `customerDetails` (full name, email, phone; Requirement 12) | none (owner decision) | not in the deck |
   | 30 | `summary` | 17 | 26 |

2. The measurement screens SHALL come before the summary, even though the deck numbers the summary
   (26) before them (29–41). The "Spec conflicts" table has no row on step order. Its introduction
   says the spec "stays the source of truth for flow", and spec §4.1 (step 16 before 17) and §4.2
   put the measurements first. Rows #1, #2 and #4 settle the measurement screens, the 15 fields
   and the waistcoat step.
3. The wizard SHALL show 28 steps when neither conditional step applies, and up to 30 when both
   apply (27 and 29 before the customer-details step was added).
4. WHEN the customer presses NEXT, the wizard SHALL move to the next shown step only if the current
   step is complete (Requirement 4.6; for `customerDetails`, Requirement 12.5).
5. WHEN the customer presses BACK, the wizard SHALL move to the previous shown step.
6. The wizard SHALL NOT let the customer reach a step that isn't shown for the current selections.
7. The SUBMIT button on screen 25 (`tailorNote`) SHALL continue to the measurements. It SHALL NOT
   submit the order (spec §4.2: Tailor Note → Measurements → Summary → Submit Order).
8. The step order SHALL be defined only in `src/config/steps.config.ts` (design steps, the
   customer-details step and the summary) and `src/config/measurements.config.ts` (measurement
   screens).
9. The `customerDetails` step SHALL come after the last measurement screen and before the summary,
   so the summary can show everything the customer is about to submit.

## Requirement 2: Conditional waistcoat step

**User story:** As a customer who chooses a 3-Piece suit, I want to choose its waistcoat, and as any
other customer I don't want to be asked.

### Acceptance criteria

1. The `waistcoat` step SHALL be shown only WHEN `jacketStyle` is `threePiece`.
2. WHEN `jacketStyle` changes from `threePiece` to another style, the system SHALL clear `waistcoat`
   immediately, so a stale waistcoat cannot reach the summary, the price, a submitted order or the
   production ticket (spec §4.3).
3. WHEN `jacketStyle` is `threePiece`, a waistcoat choice SHALL be required before the customer can continue.
4. The server SHALL reject a submitted order whose `waistcoat` is set without `jacketStyle` = `threePiece`.
5. The waistcoat is included in the 3-Piece price (screen 17 subtitle "INCLUDED WITH THE 3-PIECE SUIT").
   Only its own delta is added (Requirement 7).

## Requirement 3: Pants fabric branch

**User story:** As a customer, I want to choose whether my pants use a different fabric, so that I can
mix fabrics or keep one fabric for the whole suit.

### Acceptance criteria

1. Screen 19 (`pantsFabricChoice`) SHALL offer YES and NO, and an answer SHALL be required.
2. WHEN the answer is YES, the system SHALL show the `pantsFabric` step: the same fabric picker (family,
   then swatch) storing to `selections.pantsFabric` only.
3. WHEN the answer is NO, the pants SHALL use the jacket fabric (`selections.fabric`) and no
   `pantsFabric` SHALL be stored.
4. WHEN the answer changes from YES to NO, the system SHALL clear `pantsFabric` immediately.
5. WHEN the answer is YES, a pants family and swatch SHALL be required before the customer can continue.
6. The fabric the pants are made in SHALL be computed in one place, `effectivePantsFabric()` in
   `src/lib/selections.ts`. The summary and the production ticket SHALL both use it. The order
   record stores the raw answer (`pantsFabricChoice`, plus `pantsFabric` after YES), as spec §6 does.
7. The server SHALL reject a submitted order with a `pantsFabric` and an answer other than YES, or with
   YES and no `pantsFabric`.

## Requirement 4: Measurements

**User story:** As a customer, I want to enter my profile and each body measurement on its own guided
screen, so that the tailor gets every value needed to cut the suit.

### Acceptance criteria

1. The system SHALL collect exactly 15 fields (spec §5; "Spec conflicts" #2):

   | Field id | Spec name | Unit | Screen |
   |---|---|---|---|
   | `height` | height | inches | 29 |
   | `weight` | weight | kg | 29 |
   | `age` | age | years (whole number) | 29 |
   | `shoulderWidth` | shoulder_width | inches | 30 |
   | `sleeveLength` | sleeve_length | inches | 31 |
   | `stomach` | stomach | inches | 32 |
   | `legLength` | leg_length | inches | 33 |
   | `pantsWaist` | pants_waist | inches | 34 |
   | `hips` | hips | inches | 35 |
   | `thigh` | thigh | inches | 36 |
   | `neck` | neck | inches | 37 |
   | `bodyLength` | body_length | inches | 38 |
   | `bicep` | bicep | inches | 39 |
   | `rise` | rise | inches | 40 |
   | `wrist` | wrist | inches | 41 |

2. Height, weight and age SHALL be on one profile screen. Each of the other 12 SHALL have its own screen.
3. The thigh screen SHALL NOT show the hips video. It SHALL show its instructions, the input and the
   marked "ILLUSTRATION PENDING" area until a thigh illustration is supplied ("Spec conflicts" #8).
4. A value SHALL be accepted only if it is a positive number with at most 3 integer digits and at most
   2 decimals. Age SHALL be a whole number. These are the rules in `measurements.config.ts`.
   No upper or lower limits exist in the sources (Open question Q9).
5. A measurement screen SHALL NOT allow NEXT until its values are saved.
6. Complete selections means:
   - `fabric` has a family and a swatch;
   - every shown option and choice step has an answer;
   - `pantsFabric` has a family and a swatch when the pants answer is YES;
   - if `monogramText` is not empty, `monogramStyle` is set (current Prompt 11 behaviour);
   - all 15 measurements are saved.

   `tailorNote` and the monogram are optional.
7. A submitted order SHALL carry a copy of the 15 values taken at submission time (spec §6:
   "snapshot the measurement profile onto the order").

## Requirement 5: Monogram and tailor note data

**User story:** As a customer, I want to add an optional monogram and a note, so that the tailor
can personalise the suit.

### Acceptance criteria

1. The monogram text SHALL be at most 10 letters A–Z, stored in capitals (`sanitizeMonogramText`).
   Whether spaces, digits or accents are allowed is Open question Q8.
2. The monogram style SHALL be one of the four ids in `monogramStyles` (`sans`, `slab`, `script`, `serif`).
3. WHEN `monogramText` is empty, the submitted order SHALL NOT store a `monogramStyle` (assumption A4).
4. The tailor note SHALL be optional free text, stored as typed.
5. WHEN a submitted note is longer than `maxStoredNoteLength` (10,000 characters), the server SHALL
   reject the submission with a clear error. The wizard sets no limit (Open question Q7).

## Requirement 6: One shared `calculatePrice()`

**User story:** As the business, I want the price computed by one function everywhere, so that the
customer's total and the stored total can never disagree.

### Acceptance criteria

1. There SHALL be exactly one pricing function, `calculatePrice(selections)`, a pure function with no
   React, no I/O, no environment access and no randomness (spec §7).
2. The summary screen SHALL call it to display the total (client).
3. The order submission SHALL call it on the server, from the server's own validated selections, to
   compute the stored total.
4. The server SHALL NOT accept a total, price or delta sent by the client.
5. `calculatePrice()` SHALL read every amount from config. No component or server module SHALL
   contain a price literal or sum prices itself.
6. WHEN a price-relevant choice is missing or unknown, `calculatePrice()` SHALL throw instead of
   returning a partial total.
7. Given the same selections and config, `calculatePrice()` SHALL return the same number on client
   and server.

## Requirement 7: Pricing components, conditions and VAT

**User story:** As a customer, I want a total that adds up exactly as the options showed, so that
the price is predictable.

### Acceptance criteria

1. The total SHALL be the sum of these components (spec §7), in AED:

   | # | Component | Condition | Config source | Values |
   |---:|---|---|---|---|
   | 1 | Jacket fabric family base price | always | `fabricFamilies[].basePrice` | Wool 799, Linen 999, Cotton 799, Velvet 899, Tweed 899, Polyester Blend 699 |
   | 2 | Jacket swatch delta | always | `fabricFamilies[].swatches[].priceDelta` | Wool Navy Prince of Wales Check +99, Wool Navy Pinstripe +99, all others 0 |
   | 3 | Jacket style delta | always | `optionSteps.jacketStyle` | 2-Piece 0, 3-Piece +199, Double-Breasted +99, Safari +299, Tuxedo +299 |
   | 4 | Waistcoat delta | only if jacket style = 3-Piece | `optionSteps.waistcoat` | Single-Breasted 0, Double-Breasted +29, U-Shaped 0 |
   | 5 | Pants swatch delta | only if the pants answer is YES | `fabricFamilies[].swatches[].priceDelta` (pants swatch) | as row 2 |
   | 6 | Waistband delta | always | `optionSteps.waistband` | Belt Loops 0, Side Tabs +59 |
   | 7 | Cuff delta | always | `optionSteps.cuff` | Without 0, With +10 |
   | 8 | Monogram delta | only if `monogramText` is not empty | `monogramStep.priceDelta` | +39 |

2. The pants fabric family SHALL NOT add a base price (spec §7; screen 26: 899 + 299 + 59 + 10 = 1267).
3. WHEN the pants answer is NO, the jacket swatch delta SHALL be counted once only (row 2), not again for the pants.
4. Jacket fit, lapel thickness, lapel style, back vent, pants fit, rise, the tailor note and the
   measurements SHALL NOT affect the price. Every option of these steps has delta 0, and the formula
   has no term for them.
5. All prices SHALL be VAT-exclusive. `calculatePrice()` SHALL NOT add VAT. The summary SHALL show
   "EXC. VAT" and the config VAT note ("VAT PAYABLE BY CUSTOMER AT THE TIME OF SHIPMENT").
6. The total SHALL NOT include shipping, a discount or the free-shipping threshold. The threshold
   (AED 500, set by the owner; the design showed USD 500) SHALL stay display-only.
7. The total SHALL be displayed as `AED <amount with 2 decimals>`, without a thousands separator,
   matching screen 26 ("AED 1267.00").

## Requirement 8: Summary total

**User story:** As a customer, I want to see my real total on the summary, so that I know what I'm
ordering before I submit.

### Acceptance criteria

1. WHEN the summary is shown, the price pill SHALL show `calculatePrice(selections)` formatted per
   Requirement 7.7, replacing the "AED —" placeholder.
2. The price pill, "EXC. VAT", the VAT note and their layout SHALL stay exactly as they are now.
3. Through NEXT, the summary SHALL be reachable only with complete selections (Requirements 1.4
   and 4.6), so the total is defined there. `goTo()` in `WizardContext` doesn't check completeness;
   no UI calls it today. WHEN the summary is shown with selections that can't be priced, the pill
   SHALL show "AED —" instead of a partial total. The server check (Requirement 9.2) is what
   guarantees correctness.

## Requirement 9: Order submission

**User story:** As a customer, I want to submit my finished design as an order request, so that
2Stitchs receives it with my contact details and can make the suit.

### Acceptance criteria

1. Submission SHALL be a server action. The client SHALL send only the selections and the customer
   details. Prices SHALL NOT be sent.
2. The server SHALL validate the selections against the config and require complete selections
   (Requirement 4.6), including the conditional rules (Requirements 2.4 and 3.7). It uses
   `parseCompleteSelections()`, which is `parseSelections()` plus the completeness check
   (design §1).
3. The server SHALL validate all three customer details itself, whatever the browser did
   (Requirement 12.6): name required (1–100 characters, the limit `customer.ts` already enforces),
   email required and well-formed, and phone number required and well-formed (rules in Requirement
   12.4). No other contact field exists (Q2 is resolved).
4. The server SHALL compute the total with `calculatePrice()` (Requirement 6.3).
5. The server SHALL create a new order id that can't be guessed (random UUID), set status
   `submitted` and store the order record (Requirement 10).
6. WHEN validation fails, the server SHALL store nothing and return an error the customer can act on.
7. WHEN storing fails or no order store is configured, the server SHALL return an error, store
   nothing partial, and the wizard SHALL keep the customer's selections.
8. WHILE a submission is in progress, the submit control SHALL be disabled, so one click creates at most one order.
9. WHEN, and only when, the server has stored the order (the `ok` result of the submission action),
   the browser SHALL go to the page `/order/[id]/confirmation`, where `[id]` is the order id the
   server returned (owner decision, assumption A12). The customer SHALL be able to refresh that page
   or reopen its URL and still see the order reference. The page SHALL show exactly:
   - the title "ORDER REQUEST RECEIVED";
   - the message, in sentence case: "Thank you. Your suit order request has been received. Our team
     will contact you to confirm the details.";
   - the order reference: the id of the stored order, exactly as stored, clearly displayed, with no
     label (none is approved, Q15);
   - one button, "START A NEW DESIGN".
   No other copy, promise or order status SHALL be added. The browser SHALL NOT go to the page after
   a failed submission, and the submission flow SHALL have no second mechanism that sends an order.
   The page SHALL resolve the reference on the server through the order store, and SHALL answer an
   invalid or nonexistent reference with a real HTTP 404. Only the reference id SHALL reach the page
   (HTML, RSC payload and network responses): never the order object, the customer's name, email or
   phone, selections, measurements, price or any internal data. Knowing an id SHALL NOT give access
   to any private data (ids are random UUID v4 values); the page SHALL be marked noindex.
   WHEN the customer clicks "START A NEW DESIGN", the browser SHALL load `/design` as a new page, so
   the wizard starts at the first step with no selections, details or confirmation state. The saved
   order SHALL NOT be deleted or changed, and going back or forward SHALL NOT send an order again.
10. The confirmation SHALL NOT show order details, measurements, the customer's contact details or
    any price: only the approved copy, the order reference and the button.
11. The submit control and the customer-details capture follow the confirmed flow in Requirement 12.
    The confirmation follows requirement 9.9. No confirmation copy beyond 9.9 SHALL be invented.
12. How a stored order reaches the business was Open question Q3, now decided (Requirements 13 and
    18). Orders SHALL be stored only through the order-store interface (Requirement 10.5).
13. There is no payment step. This is an order request, not a checkout (spec §1: manual checkout;
    Requirement 12.1).
14. The existing submission handling SHALL be extended, not rewritten: `submitOrder`, `createOrder`
    and `parseOrder` keep their structure and gain the phone number and field-level customer errors
    (design §5).

## Requirement 10: Submitted order data

**User story:** As the business, I want each submitted order stored with everything needed to contact
the customer, price the order and make the suit.

### Acceptance criteria

1. An order record SHALL contain:
   - `schemaVersion` (1)
   - `id`
   - `status` (`submitted`; the later values `in_production` and `shipped` from spec §6 are not set in v1)
   - `submittedAt` (ISO 8601, set by the server)
   - `customerName`, `customerEmail` and `customerPhone` (all required, validated on the server)
   - `selections`: complete and validated, with the 15 measurement values, the monogram text and
     style, and the tailor note
   - `pricing`: `total` (from `calculatePrice()`), `currency` (`"AED"`) and `vatIncluded` (`false`)
2. The order SHALL keep its own copy of the selections and measurements. Later config or profile
   changes SHALL NOT alter it (spec §6).
3. The stored total SHALL stay as computed at submission, even if config prices change later.
4. A swatch's fabric code SHALL NOT be copied into the order. The ticket reads codes from config at
   display time, so a code supplied later appears on existing orders (assumption A6).
   **Superseded for orders stored in the database (Task 10 correction, Requirement 13.12):** the
   fabric code is stored in the order's immutable fabric snapshot and is displayed from it. This
   paragraph still describes the interim file store, which is for development only.
5. Orders SHALL be stored and read only through `src/server/orders.ts`. Reading SHALL keep requiring
   an admin session. Writing SHALL be used only by the submission action.
6. The record format SHALL map onto spec §6 `Order` as described in `design.md` ("Data mapping").
7. `customerPhone` is a required field of record version 1. Records written before it existed were
   only test fixtures (no order has ever been submitted through the site), so they are rejected as
   invalid and no migration is needed (assumption A9).

## Requirement 11: Admin production-ticket data

**User story:** As the tailor, I want a production ticket for each order with only what I need to make
it, and no price.

### Acceptance criteria

1. The ticket SHALL show only stored, validated order data and config data:
   - the customer name as the title;
   - the jacket fabric (family, swatch name and image);
   - the pants fabric (the separate pants fabric after YES, or the jacket fabric after NO);
   - for each fabric, its code, or exactly "CODE NOT ON FILE" when the code is `null`. The code is
     read from config for orders in the interim file store, and from the order's stored fabric
     snapshot for orders in the database (Requirement 13.12);
   - the suit design (style image, style caption and the fit caption);
   - the lapel thickness, lapel style, vent, rise, waistband and cuff tiles;
   - the waistcoat tile (3-Piece only);
   - a "NOTES:" line with the tailor note, or "—" when there is none.
2. The ticket SHALL NOT show the total, any price, VAT, the monogram block or the measurements block
   (screen 27; the Prompt 14 follow-up).
3. The ticket SHALL NOT receive the order's pricing or the customer's email or phone number. The
   data passed to the ticket SHALL exclude them. How the business sees the contact details is part
   of Requirement 17 and Q5, not of the ticket.
4. Order records that fail validation SHALL show "ORDER NOT FOUND", as they do now.
5. The existing server-side authentication and data-access checks SHALL stay unchanged.
6. The monogram and the measurements are stored on the order (Requirement 10) but are not on the
   ticket. How the tailor receives them is Open question Q5.

## Requirement 12: Customer details and order review (owner-confirmed flow)

**User story:** As a customer, I want to give my contact details, review my whole order, and then
send it, so that 2Stitchs knows who I am and how to reach me about my suit.

### Acceptance criteria

1. This is an **order-request workflow, not an online payment checkout**. The system SHALL NOT
   process payment, collect payment details, integrate a payment gateway or show payment copy.
2. After the last measurement screen, the wizard SHALL show a `customerDetails` step, before the
   summary (Requirement 1.9).
3. The step SHALL show this approved copy, and no other text (no field hints and no placeholder
   text), apart from the validation messages in 12.5:
   - title: "YOUR DETAILS", in the design's capitals and the existing step title style;
   - subtitle, directly under the title, **in sentence case, exactly as written, not capitalised**:
     "Enter your contact information so we can follow up on your suit order.";
   - three fields, all required, with the labels "FULL NAME", "EMAIL ADDRESS" and "PHONE NUMBER".

   No other field (address, WhatsApp number or similar) SHALL be collected.
4. The validation rules SHALL live in one shared module, `src/lib/customer.ts`, used by both the
   browser and the server:
   - name: trimmed, 1–100 characters;
   - email: trimmed and lower-cased, at most 254 characters, in the form `a@b.c`;
   - phone: trimmed, at most 30 characters; only digits, spaces, hyphens, parentheses and one
     optional leading "+"; and 7–15 digits. It is stored trimmed, as typed, with no reformatting and
     no country restriction (assumption A8, Q13).
5. NEXT on the `customerDetails` step SHALL be enabled only when all three fields are valid.
   WHEN the customer leaves a field with an invalid value (an empty field is invalid), the step
   SHALL show that field's approved message under it, in the design's capitals, and SHALL clear it
   when the field becomes valid. No message is shown before the customer has left the field. The
   messages are owner-approved, exactly as written:

   | Field | Approved validation message |
   |---|---|
   | Full name | "ENTER YOUR FULL NAME." |
   | Email address | "ENTER A VALID EMAIL ADDRESS." |
   | Phone number | "ENTER A PHONE NUMBER WITH 7 TO 15 DIGITS." |
6. The server SHALL validate the details again at submission, with the same shared rules, and SHALL
   NOT trust the browser (Requirement 9.3). Invalid details store nothing.
7. The details SHALL be held in the wizard state next to the selections, not inside
   `WizardSelections`, so they never reach `parseSelections()`, pricing or the production ticket.
   They SHALL be kept when the customer moves back and forth, and cleared by `clearAll()`. They SHALL
   NOT be stored in the browser (no storage, cookie or URL).
8. The summary SHALL show the three details in a read-only block, together with the suit
   configuration, the measurements, the tailor note and the total, so the customer reviews
   everything before submitting. The block's caption SHALL be "CUSTOMER DETAILS" (approved). It is
   the last of the review blocks. The customer changes the details with BACK.
9. The summary SHALL have one submit control, labelled "SUBMIT ORDER" (approved). It SHALL be at
   the bottom of the final summary, after everything the customer reviews (the suit tiles, the
   price, the monogram, tailor note, measurements and the "CUSTOMER DETAILS" block), in the existing
   BACK / NEXT button row, as the standard pill that NEXT uses elsewhere. It is the only control
   that submits an order (screen 25's SUBMIT doesn't: Requirement 1.7). It SHALL be enabled only
   when the selections are complete and the details are valid.
10. WHEN the customer clicks it, the client SHALL call the submission action (Requirement 9) with
    only the selections and the three details. It SHALL NOT send any price.
11. WHEN the server returns:
    - `invalidCustomer`: the result SHALL say which of the three fields failed, and the summary
      SHALL show the approved validation message (12.5) of each failed field, so the customer can
      go BACK and correct it;
    - `invalidOrder` or `unavailable`, or a request that fails (for example, no network): the
      selections and details SHALL be kept and the customer can try again.

    The messages for these results are owner-approved, exactly as written, and shown in the
    design's capitals under the buttons. None mentions payment:

    | Result | Approved message |
    |---|---|
    | `invalidCustomer` | the approved validation message (12.5) of each failed field |
    | `invalidOrder` | "YOUR ORDER IS INCOMPLETE. GO BACK AND CHECK EVERY STEP." |
    | `unavailable`, or the request itself fails (no network) | "WE COULD NOT SEND YOUR ORDER. PLEASE TRY AGAIN." |
12. WHEN the order is stored, the browser goes to the confirmation page (Requirement 9.9). Until the
    page loads, the wizard state accepts no change, so the same order can't be submitted twice; the
    confirmation page has no submit control.
13. The new step, the summary's details block and the submit control SHALL be built from existing
    controls and tokens (`DESIGN.md`: the screen 29 pill input, the standard pill, `StepNav`,
    `TextBlock`, the step title and the sentence-case `text-body` style the measurement screens
    use for the subtitle) with no new design tokens and no new design direction. No existing screen
    changes.
14. The email and phone number SHALL NOT appear in URLs, logs, the confirmation or the production
    ticket (Requirements 9.10 and 11.3).

## Requirement 13: Production order storage (Task 10, owner decisions)

**User story:** As the business, I want every submitted order kept in a managed database that survives
deployments, so that no order is lost and the team can work from it.

**Owner-approved decisions (Task 10, finalised):**
- The primary customer market is the UAE. The currency is AED.
- There are no online payments initially. An order is a request that is reviewed and confirmed by
  hand. A newly submitted order is never described as paid.
- Database: Neon PostgreSQL through Prisma. Production region: AWS Frankfurt (`aws-eu-central-1`).
  Development and preview use a **separate Neon project** with separate credentials, initially in the
  same region so the environments behave alike.
- Hosting: Vercel, with functions initially in `fra1` (Frankfurt), next to the database.
- Email: Resend. Owner and staff accounts with roles, enforced on the server.
- Every request is reviewed manually, and the customer is contacted, before it can become `CONFIRMED`.
- Prices are stored as integer fils with the currency, as a snapshot taken at submission.
- Order references are UUID v4 values, separate from customer personal data.

### Acceptance criteria

1. In production, orders SHALL be stored in Neon PostgreSQL and accessed through Prisma. The file
   store (`ORDERS_DIR`) SHALL NOT be used in production, because Vercel's file system is read-only
   (this resolves Q3).
2. The database SHALL hold persistent records for: orders; customer details; suit configuration and
   measurements; fabric selections; price snapshots; admin and staff accounts and their sessions; order status history;
   internal notes; business settings; administrative audit events; and, from Task 10.5, the
   notification outbox, delivery attempts and the abuse-protection counters (design §8.3).
3. Prices SHALL be stored as **integer minor units (fils)** with the currency `AED`, never as
   floating-point values. `calculatePrice()` is unchanged and keeps returning whole dirhams
   (assumption A3). One conversion function turns dirhams into fils at the storage boundary and
   SHALL fail rather than round if the amount is not a whole number of fils. The price and currency
   are a snapshot taken at submission and are never recalculated.
4. The customer-details, configuration, fabric and price records of an order are a **snapshot**. No
   application code path SHALL update or delete them after the order is created, so later config or
   price changes never alter a submitted order (Requirements 10.2 and 10.3 still apply).
5. Status history, notes, notification attempts and audit events SHALL be append-only.
6. Database constraints SHALL back the rules the application enforces: a positive total, currency
   `AED`, a unique permanent order reference, foreign keys that restrict deletion, a cancellation
   reason on every cancelling status-history row, and the customer length limits that already exist
   in `src/lib/customer.ts` (`customerLimits`: name 100, email 254, phone 30 characters). Task 10
   SHALL NOT introduce different limits. Orders SHALL NOT be hard-deleted by the application.
7. Multi-row writes SHALL run in one database transaction, so a failure leaves nothing partial.
8. The schema SHALL have indexes for the dashboard list (status and submission time), the
   per-order history and notes, the duplicate check, the notification retry queue (from 10.5), and the
   unique account and session lookups (design §8.3).
9. **Connections.**
   - The deployed application SHALL connect only through Neon's **pooled** (runtime) connection
     string, `DATABASE_URL`, over TLS.
   - A **direct** (unpooled) connection string, `DATABASE_URL_UNPOOLED`, MAY be used only for Prisma
     migrations and for the one-time owner bootstrap, and only in a controlled environment (the
     maintainer's machine or a protected CI job). It SHALL NOT be set in any deployed Vercel runtime
     environment, and the application code SHALL NOT read it.
   - These are the only two exceptions to "runtime uses the pooled string". Requirements 13.9,
     16.7 and 19.2 and design §8.12 state them the same way.
10. All timestamps SHALL be stored in UTC (`timestamptz`) and set by the server, never taken from the
    browser.
11. **Environments.** Production, and development with preview, SHALL be separate Neon projects with
    separate credentials. Preview and development deployments SHALL NOT be able to read or write
    production data.
12. **Historical snapshots.** For each order the database SHALL persist, in the configuration
    snapshot, **both** the stable selection ids **and** the human-readable labels and values needed to
    render the order later (style, fit, lapel, vent, rise, waistband and cuff labels, waistcoat,
    pants-fabric choice, monogram text and style name, the tailor note, the measurement labels and
    units, and the asset keys of the images shown). The order SHALL render from this snapshot and
    SHALL NOT depend on the current catalogue, style labels or configuration being unchanged. If an
    option or image is later retired, the stored label still shows, and a missing image shows the
    label only.
    **Fabric snapshot (Task 10 correction).** Every submitted order SHALL preserve its complete fabric
    selection independently of the current catalogue:
    1. For the jacket fabric **and** for the pants fabric, the immutable order snapshot SHALL store the
       stable fabric id (the fabric family id), the **fabric code** (or `null` when none is on file),
       the fabric display name, the selected swatch id, the swatch label, and the image or asset key
       shown for the swatch. When the customer answered NO to a different pants fabric, the pants entry
       is a copy of the jacket entry and is marked as the same as the jacket.
    2. These values SHALL be copied from the catalogue by the server at the moment of submission, in
       the same transaction as the order, and SHALL never be updated or deleted afterwards.
    3. Rendering a historical order (the dashboard detail view and the production ticket) SHALL use only
       the stored fabric snapshot. It SHALL NOT look a fabric up in the current fabric configuration.
    4. A later fabric rename, removal, code change or asset-mapping change SHALL NOT change what an
       existing order displays, including its fabric code. A code that was `null` at submission stays
       `null` on that order, so the ticket shows "CODE NOT ON FILE" for it even if a code is supplied
       later (see Q36).
    5. Tests SHALL prove that an old order still renders correctly after the current catalogue changes
       (Tasks 10.2 and 10.4).
    This supersedes Requirement 10.4 and assumption A6 for database orders. It does not change pricing,
    the submission behaviour, or the completed Task 7 and Task 8 work: the wizard still sends only ids,
    and the server adds the snapshot.
13. Reading a snapshot SHALL validate its structure and schema version, not the current catalogue. A
    record that is structurally unreadable SHALL be reported to the admin as unreadable, not silently
    dropped.
14. `src/server/orders.ts` SHALL stay `server-only`, and `createOrder`, `listOrders`, `getOrder` and
    `getOrderReference` SHALL keep their current signatures and result shapes, so
    `app/design/actions.ts` and the confirmation route keep working (Requirement 10.5). The one
    allowed change is additive: `ProductionOrder` gains the stored fabric snapshot (and the display
    snapshot) that the ticket needs to render without the catalogue. It still has no price, email or
    phone number.
15. No secret (connection string, API key, session secret) SHALL be committed or exposed to the
    browser. None SHALL use a `NEXT_PUBLIC_` name.

## Requirement 14: Order processing on the database

**User story:** As the business, I want each order checked and priced on the server and saved all at
once with a permanent reference, so that the stored order can be trusted.

### Acceptance criteria

1. Validation SHALL stay exactly as built: `parseCompleteSelections()`, then
   `parseCustomerDetails()`, then `calculatePrice()`, with the same results
   (`ok`, `invalidOrder`, `invalidCustomer` with `fields`, `unavailable`) and the same approved
   messages. Task 10 SHALL NOT change pricing, customer validation, the `submitOrder` function
   signature, its public results, or what the browser sends.
2. A price, total or delta sent by the browser SHALL be ignored. The stored price is the server's own
   `calculatePrice()` result.
3. **Transaction ownership.** `createOrder(record)` in `src/server/orders.ts` SHALL own the
   order-creation transaction. `submitOrder` SHALL keep only calling `createOrder` and SHALL NOT start
   a transaction or call `after()`.
4. **Task 10.2** SHALL make that transaction write, atomically: the order, the customer snapshot, the
   configuration snapshot (ids and labels), the price snapshot, the first status-history row
   (`NEW_REQUEST`, written by the system), and one audit event (`ORDER_SUBMITTED`, system). It SHALL NOT
   write notification outbox rows.
5. **Task 10.5** SHALL extend **the same transaction** so that it also writes the two notification
   outbox rows (Requirement 18.3). From then on, the order and its outbox rows are committed atomically
   or not at all. After that transaction has committed (and only then), `createOrder` SHALL register
   the post-commit dispatch with Next.js `after()`. If it rolls back, nothing is registered.
6. If any write fails, none SHALL remain, and the result SHALL be `unavailable`.
7. The **order reference** SHALL be generated on the server with `crypto.randomUUID()` (UUID v4), be
   unique and permanent, and never be reused or changed. It is the id the browser receives and the id
   in `/order/[id]/confirmation`. It carries no personal data and is stored apart from the customer
   details.
8. `/order/[id]/confirmation` SHALL keep its behaviour (Requirement 9.9): refresh-safe, a real HTTP 404
   for an invalid or nonexistent reference, noindex. `getOrderReference()` SHALL read only the
   reference column. How the 404 is produced when the database is the source is decided by the
   technical spike (Task 10.0, Q30).
9. The public confirmation, the submission result and every public response SHALL NOT contain
   customer details, measurements, selections, price, status, timestamps or internal data.
10. A failure to write the order SHALL NOT navigate the customer to the confirmation and SHALL keep the
    wizard data (unchanged behaviour).
11. A failure to send email SHALL NOT affect the stored order or the result (Requirement 18.5).
12. **Duplicate and repeated submissions.** The server SHALL protect against a repeated submission
    without changing `submitOrder`'s signature or result shapes: inside the creation transaction,
    after taking a transaction-scoped lock on the fingerprint, `createOrder` looks for an order with
    the same fingerprint created within a short window (default 10 minutes, a configuration value). The
    fingerprint is a keyed hash (HMAC-SHA256 with a server secret) of the normalised customer email and
    the canonical selections, so it contains no readable personal data. If one is found, `createOrder`
    returns that order's reference and creates nothing, so a repeated or retried request gets the same
    `ok` result and the same reference. The window and the secret are configuration, not hardcoded.
    The client's double-click protection is unchanged. (This resolves Q26.)

## Requirement 15: Order status workflow

**User story:** As the business, I want each request to move through a defined workflow that records
who changed it and when, so that nothing is accepted without a person reviewing it.

### Acceptance criteria

1. An order SHALL have exactly one of these statuses: `NEW_REQUEST`, `UNDER_REVIEW`,
   `CUSTOMER_CONTACTED`, `CONFIRMED`, `IN_PRODUCTION`, `QUALITY_CHECK`, `READY`, `DELIVERED`,
   `CANCELLED`.
2. Every new customer submission SHALL begin as `NEW_REQUEST`. The server sets it during order
   creation (Task 10.2). The customer cannot choose it. The first history row is written by the system
   in that transaction and does not depend on the dashboard or on the transition controls of Task 10.4.
3. Only an authenticated admin user with the permission to change status SHALL change a status
   (Requirement 16). No order SHALL be accepted (`CONFIRMED`) automatically.
4. The server SHALL accept only these transitions. Anything else, including repeating the current
   status, SHALL be rejected:

   | From | Allowed next statuses |
   |---|---|
   | `NEW_REQUEST` | `UNDER_REVIEW`, `CANCELLED` |
   | `UNDER_REVIEW` | `CUSTOMER_CONTACTED`, `CANCELLED` |
   | `CUSTOMER_CONTACTED` | `CONFIRMED`, `UNDER_REVIEW`, `CANCELLED` |
   | `CONFIRMED` | `IN_PRODUCTION`, `CANCELLED` |
   | `IN_PRODUCTION` | `QUALITY_CHECK`, `CANCELLED` |
   | `QUALITY_CHECK` | `READY`, `IN_PRODUCTION`, `CANCELLED` |
   | `READY` | `DELIVERED`, `CANCELLED` |
   | `DELIVERED`, `CANCELLED` | none (terminal) |

5. `CONFIRMED` SHALL be reachable only from `CUSTOMER_CONTACTED`, which is reachable only from
   `UNDER_REVIEW`, so an order is accepted only after manual review and customer contact. This resolves
   Q17.
6. **Cancellation.** A change to `CANCELLED` SHALL require a cancellation reason (trimmed, 1 to 500
   characters; the upper bound is an implementation limit the owner may adjust). The reason SHALL be
   saved in the status-history row. A cancellation without a reason SHALL be rejected, on the server
   and by a database constraint.
7. Each change SHALL, in one transaction: update the order only if its status is still the one the
   user saw; add a history row with the previous status, the new status, the acting user, the server
   timestamp and (for a cancellation) the reason; and add an audit event. If another user changed it
   first, the change SHALL fail and the user SHALL see the current status.
8. Status history SHALL be append-only and visible on the order's detail view.
9. No status SHALL mean "paid", and no screen or email SHALL say or imply that an order is paid or
   that payment was taken (Requirement 12.1). Before `CONFIRMED`, wording SHALL describe a request,
   not an accepted order.
10. Status changes SHALL NOT send a customer email in Task 10 (none is approved).

## Requirement 16: Admin accounts, roles and permissions

**User story:** As the owner, I want my staff to have their own accounts with limited permissions, so
that the right people can work on orders and only I can manage access and settings.

### Acceptance criteria

1. There SHALL be individual admin accounts (email, name, password) with one role each: `OWNER` or
   `STAFF`. An account can be active or deactivated. Accounts are never deleted (audit events refer
   to them).
2. Permissions SHALL be:

   | Permission | OWNER | STAFF |
   |---|---|---|
   | View all orders and complete order details | Yes | Yes |
   | View customer contact information and measurements | Yes | Yes |
   | Change order status | Yes | Yes |
   | Add internal notes | Yes | Yes |
   | Manage staff access (create, deactivate, reset password) | Yes | No |
   | Manage business settings | Yes | No |
   | View audit history | Yes | No |

3. Every permission SHALL be enforced on the server: in each data function and each server action,
   not only by hiding links. Direct requests (a forged POST, an old URL) SHALL be refused without the
   permission. The account's role, active state and "must change password" state SHALL be read from
   the database on every request, so a change takes effect at once.
4. The existing implementation SHALL be reused and extended, not replaced (assumption A15): the scrypt
   password hash format and parameters, constant-time comparison, the `HttpOnly`, `Secure`,
   `SameSite=Strict` cookie scoped to `/admin`, the failure delay and the fail-closed behaviour. They
   change only if a documented security issue requires it. No third-party identity provider SHALL be
   added.
5. **Sessions** SHALL be stored server-side as a keyed hash of a random token, so they can be revoked. A
   session SHALL end at its **absolute lifetime of eight hours**, after **30 minutes without activity**,
   on sign-out, on account deactivation, on a password change, and on a role change. Activity is
   recorded on the server.
6. Failed sign-ins SHALL show one generic message and SHALL be delayed and counted per account, with a
   temporary lock after repeated failures. Failed and successful sign-ins SHALL be audited.
7. **Accounts.**
   - There SHALL be no default or shared credentials. The first `OWNER` SHALL be created once, from the
     command line, by a script that reads the password from standard input (like
     `scripts/hash-admin-password.mjs`). It MAY use the direct connection string under Requirement 13.9.
   - Only an `OWNER` can create a staff account and deactivate or reactivate one.
   - Only an `OWNER` can **initiate a staff password reset**. The system SHALL create a one-time
     temporary password, show it once to the owner, store only its hash, and revoke the account's
     sessions. It SHALL NOT be emailed or logged.
   - A staff account with a temporary password SHALL be forced to **choose a new password at its next
     sign-in**. Until it does, the server SHALL refuse every action except changing the password.
   - Passwords SHALL meet a minimum length (proposed 12) and SHALL never be logged, emailed or stored in
     plain text.
8. **Two-factor authentication.** The `OWNER` account SHALL use two-factor authentication, and the
   system SHALL refuse an `OWNER` sign-in in production without it. This SHALL be built before launch
   (Task 10.3) and checked in Task 10.6. The method and recovery process are Q34.
9. The last active `OWNER` SHALL NOT be deactivated or demoted.
10. Audit events SHALL record: sign-in and sign-out (including failures), account changes, password
    resets, two-factor changes, status changes (with the cancellation reason's presence, not its
    text), notes added, setting changes, notification re-queues and, by default, views of an order's
    contact details (Q32). Events SHALL contain ids and the acting user, not customer contact
    details. Only an `OWNER` can read them. They are append-only.
11. The legacy single-password admin (`ADMIN_PASSWORD_HASH`) SHALL be removed when accounts ship, and
    admin access SHALL fail closed when the new configuration is missing.
12. Business settings SHALL be limited to the business's essential contact details and the business
    notification recipients (Requirement 17.5). Prices, the fabric catalogue and product
    configuration are not settings and SHALL NOT be added to Task 10.

## Requirement 17: Admin order-management dashboard

**User story:** As owner or staff, I want to see incoming requests and work them through the workflow,
so that every request is reviewed and followed up.

### Acceptance criteria

1. An authenticated list of orders SHALL show the reference, submission time and current status,
   newest first, filterable by status, with paged results.
2. An order detail view SHALL show, to both roles: the reference, status and submission time; the
   customer's name, email and phone number; the full configuration (rendered from the historical
   snapshot, Requirement 13.12, with the fabrics, codes and images taken from the stored fabric snapshot,
   never from the current catalogue) and the 15 measurements; the price as stored (AED, excluding VAT,
   formatted from fils); internal notes; the status history with any cancellation reason; and the
   notification state (from Task 10.5).
3. The detail view SHALL let the user change the status (only valid next statuses are offered; the
   server validates them again), enter a cancellation reason when cancelling, and add an internal note
   (append-only, author and time recorded).
4. The existing production ticket (`/admin?order=<id>`, screen 27) SHALL stay unchanged: it still
   excludes price, email, phone, monogram and measurements (Requirement 11). The dashboard links to it.
   The ticket SHALL require the permission to view orders.
5. Staff management, business settings and audit history SHALL be `OWNER`-only pages and actions.
   Business settings are: the business notification recipients and the essential business contact
   details (the exact field list is confirmed with the dashboard proposal, Q19).
6. Admin pages SHALL be `noindex`, SHALL NOT be cached, and SHALL put no order data in the prerendered
   shell, the page source or client data without a valid session (as the ticket does now).
7. The dashboard SHALL use existing tokens and components and SHALL NOT use payment wording. It has no
   reference screenshots, so its layout and copy are proposed for owner approval before it is built
   (Q21).
8. A record that cannot be read SHALL be shown as unreadable, with its reference, so it is not lost.

## Requirement 18: Transactional email notifications

**User story:** As the customer, I want an acknowledgement with my order reference; as the business, I
want to be told about each new request, so that nothing waits unnoticed.

### Acceptance criteria

1. Email SHALL be sent through Resend (API key and verified sending domain are account configuration).
   English is the initial language. The layout and copy of both emails SHALL be approved by the owner
   **before** they are built (Q21).
2. For each successfully stored order there SHALL be two emails:
   - a **customer acknowledgement** containing the order reference and stating that the request was
     **received**. It SHALL NOT say the order is accepted, confirmed or paid;
   - a **business notification** containing the order reference, the submission time and a link to the
     order in the admin dashboard that needs a signed-in session.
3. **Outbox timing.** Both emails SHALL be queued as outbox rows inside the same transaction that
   stores the order, with a unique key per order and kind. This is added in **Task 10.5** by extending
   `createOrder`'s transaction (Requirement 14.5). It does not exist in Task 10.2. Once 10.5 is complete,
   the order and its two outbox rows are committed atomically.
4. The dispatcher SHALL run only after the transaction has committed: one immediate attempt registered by
   `createOrder` with `after()`, then retries from a scheduler, with backoff and a maximum number of
   attempts (design §8.11). Every attempt SHALL be recorded.
5. An email failure SHALL NOT roll back the order, change the submission result, or affect the
   confirmation page.
6. Duplicate delivery SHALL be prevented by the unique outbox key, a row claim with a lease so two
   workers cannot send the same row, and Resend's idempotency key (valid for 24 hours, so automatic
   retries SHALL finish within 24 hours of the first attempt).
7. Emails SHALL NOT contain customer contact details, measurements, configuration selections or price,
   and SHALL NOT put them in any URL. Subject lines SHALL NOT contain personal data.
8. A row that exhausts its attempts or fails permanently SHALL be marked failed, be visible in the
   dashboard, and be re-queueable (by an `OWNER`, Q32).
9. Outside production, no email SHALL reach a real customer address. Non-production environments
   SHALL suppress sending or send only to allow-listed test recipients.
10. **Global limits and circuit breaker.** The system SHALL cap the number of emails sent per hour and
    per day, in total and per kind. Rows over the cap wait for the next window; they are not dropped. A
    circuit breaker SHALL stop sending after consecutive provider failures, and retry after a cool-down
    with a single probe. While the breaker is open, orders are still stored and rows still queue, and
    the dashboard shows that sending is paused. The thresholds are configuration (Q35).
11. The Resend API key and connection strings SHALL NOT be logged. Logs SHALL contain ids, outcomes and
    error codes, not recipients or content.
12. No marketing content, tracking pixels or payment wording SHALL be included.

## Requirement 19: Deployment and reliability on Vercel and Neon

**User story:** As the owner, I want the site deployed so that orders are safe, recoverable and not
exposed, and so that I can check this before real customers use it.

### Acceptance criteria

1. The design SHALL list every required environment variable, its scope (Production, Preview,
   Development) and whether it is secret (design §8.12). No secret SHALL be hardcoded or committed.
   `.env*` is already in `.gitignore`.
2. Production SHALL use its own Neon project and credentials. Preview and development SHALL use a
   separate Neon project. A production credential SHALL NOT exist in Preview or Development scope.
   `DATABASE_URL_UNPOOLED` SHALL NOT exist in any deployed Vercel scope (Requirement 13.9).
3. **Region.** Production SHALL start in AWS Frankfurt (`aws-eu-central-1`) with Vercel functions in
   `fra1`. Before production launch, the latency of Frankfurt SHALL be **benchmarked against
   Singapore** (a temporary Neon project and functions in `sin1`) for the operations that touch the
   database: order submission, the confirmation lookup, and the admin list and detail pages. Nothing
   SHALL claim Frankfurt is guaranteed to be fastest. The owner decides from the measured results. Moving
   the region before launch needs no data migration.
4. **Privacy.** The UAE privacy and data-transfer review is a **production launch blocker** (Q23). Frankfurt
   hosting SHALL NOT be described as satisfying UAE privacy or data-transfer requirements. The review
   covers where customer data, measurements and emails are stored and processed (Neon, Vercel, Resend),
   retention and deletion, and any notice to customers. No document or screen SHALL claim compliance
   until it is complete.
5. Schema changes SHALL follow one documented procedure: develop and review SQL migrations, apply them
   to preview, take a restore point, apply them to production with the direct connection **before** the
   code that needs them is promoted, and verify with `prisma migrate status`. `migrate dev`,
   `migrate reset` and `db push` SHALL NOT be run against production. A destructive migration SHALL need
   explicit owner approval. The procedure stays in this specification (design §8.12) unless a separate
   documentation change is approved.
6. **Backups.** Production SHALL have independent **encrypted** backups outside Neon in addition to
   Neon's restore history, and a documented, tested restore procedure. The Neon plan is recommended
   as **Launch**, subject to the owner's budget approval, with the restore history set to seven days
   if the plan offers it. A restore drill SHALL pass before launch.
7. Admin sessions SHALL be secure: `HttpOnly`, `Secure`, `SameSite=Strict`, scoped, hashed server-side,
   revocable, limited by an eight-hour absolute lifetime and a 30-minute idle timeout. Admin responses
   SHALL NOT be cached.
8. **Abuse prevention** (resolves Q12 and Q25 at requirement level; mechanism and thresholds are Q35).
   Production SHALL have, before launch:
   - a per-IP and a per-email limit on order submission;
   - bot protection on submission;
   - duplicate-submission protection (Requirement 14.12);
   - global email-send limits and a circuit breaker (Requirement 18.10);
   - safe handling of retried and repeated requests (idempotent results).
   A rate-limited request SHALL return an existing result (`unavailable`) unless the owner approves new
   wording. Bot protection SHALL NOT change the `submitOrder` signature; if it needs a visible element
   or a change to the summary step, that change needs owner approval first.
9. Errors SHALL be logged as structured entries without personal data or secrets. A database error
   during submission SHALL give the customer the existing `unavailable` message. A notification that
   cannot be sent SHALL be visible to the admin.
10. A deployment verification checklist SHALL pass on a preview deployment and again on production
    before customers are sent to it (design §8.12).
11. **Dependencies and Next.js.** The planned dependencies are `prisma`, `@prisma/client`,
    `@prisma/adapter-neon` and `resend`, plus any package the owner approves later. Before database work
    starts, Next.js SHALL be upgraded from 16.4.2 to the latest **stable**, security-patched 16.x
    release available at that time (not a canary). After the upgrade, the full Task 7 and Task 8
    regression suites, lint, typecheck and the production build SHALL pass; a successful build alone is
    not enough.
12. Known blockers SHALL be cleared before launch: the fabric-code decision (Q36), the UAE privacy and data-transfer review (Q23), the
    abuse protections of 19.8, owner two-factor authentication (Requirement 16.8), the region
    benchmark (19.3) and the restore drill (19.6).

---

## Assumptions

| # | Assumption | Basis |
|---|---|---|
| A1 | `calculatePrice(order)` in spec §7 takes the order's selections (`WizardSelections`). | The selections hold every price input. |
| A2 | "If different fabric chosen" (spec §7) means the pants answer is YES, even if the customer then picks the jacket's own swatch. | Spec §6 `pants_fabric_swatch_id` is "nullable = same as jacket"; the formula keys on that field being set. See Q4. |
| A3 | All config amounts are whole dirhams, so summing JavaScript numbers is exact. | Every amount in the sources is an integer. |
| A4 | An empty monogram text means there is no monogram, so its style is dropped from the order. | Spec §7 charges only for non-empty text; spec §6 pairs style with text. |
| A5 | v1 has no user accounts (`/account` is Phase 2), so the order carries the customer's name, email, phone number and measurement copy directly instead of `user_id` and `measurement_profile_id`. | Spec §3 and §6. |
| A6 | Fabric codes are read from config when the ticket is displayed. **Superseded for database orders (Task 10 correction):** the code is stored in the order's fabric snapshot and displayed from it (Requirement 13.12). A6 still describes the interim file store. | Original basis: codes were all `null`, so a later code list would apply to existing orders. The owner then required complete, catalogue-independent historical orders. The consequence is Q36. |
| A7 | The summary stays a wizard step inside `/design` rather than the separate `/design/summary` route in spec §3. | The wizard state is in memory only and the current summary is built as a step. See Q6. |
| A8 | Phone rules: required, trimmed, at most 30 characters, digits, spaces, hyphens, parentheses and one optional leading "+", with 7–15 digits (15 is the international maximum), stored as typed, no country restriction. | **Approved by the owner** (Q13 resolved). |
| A9 | `customerPhone` becomes a required field of record version 1 with no version bump and no migration. | No order has been submitted through the site: only test fixtures exist, and the submit control doesn't exist yet. Old fixtures are rejected, as already happens for records without a version. |
| A10 | The customer-details step sits between the last measurement screen and the summary. | The owner's flow puts entering the details before the review, and the summary is the review. |
| A11 | The "SUBMIT ORDER" control sits at the bottom of the final summary, after the review blocks, in the existing BACK / NEXT button row as the standard 287×42 pill (`StepNav`), which the summary doesn't use for NEXT today. | **Approved by the owner**: the button belongs at the bottom of the final summary, after the customer has reviewed everything. It reuses an existing control and adds no new design. |
| A12 | The confirmation is the page `/order/[id]/confirmation` (spec §3), reached by a full page load after a stored order. | **Owner-approved behaviour** (Task 8, revised): the reference survives a refresh or a reopened URL. An in-wizard screen was built first and replaced, because a refresh lost the reference. The reference is looked up on the server; an unknown one is a 404 (design §6.5). |
| A13 | All config prices stay whole dirhams (A3), so fils = dirhams × 100 exactly. The conversion happens once, inside the store, so `createOrder` keeps accepting `pricing.total` in dirhams and `submitOrder` doesn't change. | Keeps pricing and submission untouched (owner constraint). If a non-whole price ever appears, the conversion fails instead of rounding. |
| A14 | The permanent order reference is the random UUID v4 the site already uses, stored apart from the customer's details. | **Owner decision** (Q18). The confirmation route, its 404 behaviour and its privacy checks are built and tested on it. |
| A15 | The existing admin authentication is extended (individual accounts, database sessions, roles), not replaced by a third-party provider. | The owner asked not to replace working security unnecessarily. The scrypt hashing, cookie settings, failure delay and fail-closed behaviour are sound. What is missing is individual accounts and revocation, which a stateless cookie cannot provide (it says so in `admin-auth.ts`). |
| A16 | No file-store data is migrated. | Assumption A9: only test fixtures exist. **The owner should confirm that no real order exists in any `ORDERS_DIR`.** |
| A17 | The configuration snapshot is two versioned JSONB documents written once: `selections` (stable ids and the 15 measurements) and `display` (labels, values and image keys). The fabric snapshot is stored in its own table, `order_fabrics`, with typed columns. Query fields (status, time, reference) are normal columns. | **Owner decision** (Q28): orders render without the current catalogue. Nothing queries by option, so typed columns for 15 measurements and about 20 option fields would add migrations without a use. |
| A18 | Prices and wizard options stay in code config. Business settings are only the business contact details and notification recipients. | Project rule: prices live only in config and are summed only by `calculatePrice()`. **Owner decision** (Q19). |
| A19 | The customer receives one email at submission (the acknowledgement). Status changes send no customer email. | Only the acknowledgement and the business notification were approved. |
| A20 | The production ticket (Requirement 11) is unchanged. The order detail view for owner and staff is a separate screen. | Keeps Requirements 11.2, 11.3 and 12.14 true: the ticket still never receives price, email or phone. |
| A21 | The business notification goes to one or more recipient addresses held in the owner-only business settings. | **Owner decision** (Q19). The addresses themselves are Q21. |
| A22 | A repeated submission is detected on the server by a keyed fingerprint of the normalised email and the selections inside a short window, and returns the existing reference. `submitOrder`'s signature and results do not change. | The owner asked for duplicate protection without changing the public behaviour (Q26). The window length is configuration. |
| A23 | Hosting in Frankfurt is not treated as satisfying UAE privacy or data-transfer requirements. | Owner instruction. The UAE review (Q23) is a launch blocker, and Frankfurt is benchmarked against Singapore, not assumed fastest. |
| A24 | E9 and E10 in `design.md` are error examples (they throw `PricingError`), not totals. They are tested as rejections that store nothing. | They have no price, so they cannot have a fils value. E1–E8 are the totals. |

## Open questions

None of these may be guessed. Tasks that depend on them are marked blocked in `tasks.md`.

| # | Question | Blocks |
|---|---|---|
| Q1 | **Resolved.** The owner approved the confirmation copy and behaviour (Requirement 9.9). The submit control and the customer-details capture were settled by Requirement 12. | — |
| Q2 | **Resolved.** Full name, email address and phone number are required; nothing else is collected. | — |
| Q3 | **Resolved (owner decisions, Task 10).** Orders are stored in Neon PostgreSQL through Prisma on Vercel, and the business and customer are notified by Resend email (Requirements 13 and 18). The remaining details are the open questions Q21, Q23, Q24, Q29, Q30, Q32, Q33, Q34 and Q35. | — |
| Q4 | Pants YES with the same swatch as the jacket: charge the pants swatch delta again (current reading, A2) or not? | Confirmation only; the formula is implemented as A2 |
| Q5 | **Narrowed.** Owner and staff can now see the contact details, measurements and monogram on the dashboard's order detail view (Requirement 17.2). Still open: how the tailor who makes the suit (who may not have an account) gets the measurements and the monogram, since the production ticket still excludes them. | Production use |
| Q6 | Keep the summary inside `/design` (A7) or move it to `/design/summary` as in spec §3? | Nothing in this spec |
| Q7 | Tailor-note length limit: the wizard has none, the server accepts up to 10,000 characters. | Requirement 5.5 wording |
| Q8 | Monogram: are spaces, digits or accents allowed? | Nothing (A–Z only stays) |
| Q9 | Measurement ranges (minimum and maximum per field)? | Nothing (format rules only) |
| Q10 | Is the VAT note's wording and treatment correct, and is shipping ever charged below the unconfirmed free-shipping threshold? | Launch |
| Q11 | A pants fabric from a pricier family adds no base price (for example, Polyester Blend jacket with Linen pants totals from 699). The spec states this rule; please confirm it is intended. | Confirmation only |
| Q12 | **Resolved at requirement level (Q25).** Rate limiting, bot protection, duplicate protection and email-send limits with a circuit breaker are required before launch (Requirement 19.8). The mechanism and thresholds are Q35. | — |
| Q13 | **Resolved.** The phone rule (A8) is approved: 7–15 digits, spaces, hyphens and parentheses allowed, an optional leading "+", no country restriction, stored as typed. | — |
| Q14 | **Resolved.** The owner approved all copy for the new screens: the title, subtitle, labels, summary caption, button label and button position (Requirements 12.3, 12.8, 12.9), the three field validation messages (12.5) and the two submission failure messages (12.11). Nothing remains open under it. | — |
| Q15 | The order reference is shown without a label, because none was approved. A bare id may be unclear to the customer. Should a label be added, and what should it say? | Nothing (confirmation works without it) |
| Q16 | **Resolved.** The confirmation is a page the customer can refresh or reopen (Requirement 9.9). | — |
| Q17 | **Resolved (owner).** The status workflow is Requirement 15.4: `NEW_REQUEST` → `UNDER_REVIEW` or `CANCELLED`; `UNDER_REVIEW` → `CUSTOMER_CONTACTED` or `CANCELLED`; `CUSTOMER_CONTACTED` → `CONFIRMED`, `UNDER_REVIEW` or `CANCELLED`; `CONFIRMED` → `IN_PRODUCTION` or `CANCELLED`; `IN_PRODUCTION` → `QUALITY_CHECK` or `CANCELLED`; `QUALITY_CHECK` → `READY`, `IN_PRODUCTION` or `CANCELLED`; `READY` → `DELIVERED` or `CANCELLED`; `DELIVERED` and `CANCELLED` are terminal. A cancellation reason is required and saved in the history (1 to 500 characters; the upper bound is an implementation limit the owner may adjust). | — |
| Q18 | **Resolved (owner).** The permanent order reference is a UUID v4, separate from customer personal data. No short number is added. | — |
| Q19 | **Narrowed.** Resolved in scope: owner-only settings are the essential business contact details and the business notification recipients. Prices, fabrics and product configuration are not settings. Still open: the exact list of contact-detail fields, to be confirmed with the dashboard proposal. | Task 10.4 (settings page fields only) |
| Q20 | **Resolved (owner).** The owner creates and deactivates staff accounts and initiates staff password resets; a staff member must change a temporary password at next sign-in; the owner uses two-factor authentication before production launch; sessions last 8 hours at most and end after 30 minutes idle. The minimum password length (12) is a proposed default. The two-factor method and recovery are Q34. | — |
| Q21 | **Open (narrowed).** English is the initial email language, and the owner must approve the layout and copy of both emails before they are built. Still needed: the email wording, the sender name and address and the domain to verify in Resend, the business recipient address(es), and the copy and layouts of the admin sign-in, dashboard and settings screens (they have no reference screenshots). | Tasks 10.4 and 10.5 |
| Q22 | **Resolved (owner).** Production: Neon in AWS Frankfurt (`aws-eu-central-1`) with Vercel functions in `fra1`. Development and preview: a separate Neon project and credentials, initially in the same region. Neon plan: Launch recommended, subject to the owner's budget approval, with up to seven days of restore history if the plan allows. Independent encrypted backups and a tested restore procedure are required. Frankfurt is benchmarked against Singapore before launch, and is not claimed to be fastest. Backup details are Q33. | — |
| Q23 | **Open (launch blocker).** The UAE privacy and data-transfer review: where Neon, Vercel and Resend store and process customer data, any cross-border transfer, retention and deletion periods, the privacy notice, and the legal basis. Hosting in Frankfurt is not assumed to satisfy it, and no document claims compliance until it is complete. It needs the owner or their legal adviser. | Task 10.6 (production launch) |
| Q24 | **Open.** Which Vercel plan will be used, and how often can the retry scheduler run? Documentation found during this review disagrees on Hobby cron limits (once per day in one place, every 15 minutes in another), so verify against the actual account. Alternatives: a paid plan, or an external scheduler calling the protected endpoint. | Tasks 10.5 and 10.6 |
| Q25 | **Resolved at requirement level (owner).** Production needs per-IP and per-email submission limits, bot protection, duplicate-submission protection, global email-send limits with a circuit breaker, and safe handling of retries (Requirement 19.8). The mechanism and thresholds are Q35. | — |
| Q26 | **Resolved.** Server-side duplicate protection uses a keyed fingerprint of the normalised email and the selections inside the creation transaction, so a repeat inside a short window returns the existing reference. `submitOrder`'s signature and results do not change (Requirement 14.12). | — |
| Q27 | **Resolved.** The price snapshot is the total in fils, the currency `AED` and the VAT flag, taken at submission and immutable. A line-item breakdown or pricing version is not stored, because `calculatePrice()` returns only a total and Task 10 may not change it. | — |
| Q28 | **Resolved, corrected.** The order stores the stable ids and the human-readable labels and values, plus image asset keys, so it renders without the current catalogue (Requirement 13.12). The **fabric code is stored too**, in the fabric snapshot (jacket and pants), so a later fabric rename, removal, code change or asset change cannot alter an existing order. | — |
| Q29 | **Narrowed.** Decided: tests use Node's built-in `node:test`, and integration tests use a disposable test database in the development Neon project, with a guard that refuses to run against anything else. Still open: how `node:test` loads this repository's TypeScript, which uses the `@/` alias and extensionless imports that Node 23.4 does not resolve itself (a Node type-stripping flag plus an import map or loader; any dev dependency needs owner approval). It is settled in Task 10.0a. | Tasks 10.0a and 10.1 |
| Q30 | **Open (prerequisite).** The technical spike of design §8.15 (Task 10.0b): Prisma 7 with the Neon adapter in the real server runtime; whether the database can be used inside `proxy.ts` (if not, option A, B or C of design §8.7, where C is an owner decision); `after()` from `createOrder` in the server-action request; the Prisma 7 configuration, Node and migration behaviour; and a real HTTP 404 for unknown references. Its report must be accepted before 10.1 starts. | Tasks 10.1 and later |
| Q31 | **Approved (owner).** Add `prisma`, `@prisma/client`, `@prisma/adapter-neon` and `resend` (versions pinned at install). Upgrade Next.js from 16.4.2 to the latest stable, security-patched 16.x release available when implementation begins (not a canary), then run the full Task 7 and Task 8 suites, lint, typecheck and build. Nothing is installed or upgraded in this documentation pass. | Executed in Task 10.0a |
| Q32 | **Open (defaults apply until answered).** Confirm: audit views of customer contact details (proposed: yes, `ORDER_VIEWED`); how long audit events are kept; who can re-queue a failed notification (proposed: `OWNER` only). Customer emails on status changes and Resend delivery webhooks are not part of Task 10 (assumption A19). | Task 10.3 (audit) |
| Q33 | **Open.** Backups and recovery details: the destination of the independent encrypted backups (a different account from Neon), the schedule and retention, who holds the encryption key, the acceptable data loss and recovery time (measured in the drill, not promised), and approval of the Neon Launch plan cost. | Task 10.6 |
| Q34 | **Open.** Owner two-factor authentication: the method (proposed: an authenticator-app time-based code, RFC 6238), recovery codes and the lost-device process, whether `STAFF` also need it, and whether a library is allowed instead of `node:crypto`. | Task 10.3 |
| Q35 | **Open.** Abuse protection details: the bot-protection mechanism (an invisible, header-based one is preferred; a visible challenge needs owner approval and a change to the summary step), the per-IP and per-email limits, the global email caps and circuit-breaker thresholds, and the duplicate window (default 10 minutes). Rejected requests use the existing `unavailable` message unless the owner approves new wording. | Tasks 10.5 and 10.6 |
| Q36 | **Open (confirm; does not block building).** Because the fabric code is snapshotted, an order placed while a swatch has no code keeps `null` and shows "CODE NOT ON FILE" even after a code is supplied. Real fabric codes are still missing (steering file). Proposed: supply and confirm the codes before launch, so launch orders carry them. Correcting an old order afterwards is outside Task 10, because snapshots are immutable. Is this acceptable? | Task 10.6 (launch checklist) |
