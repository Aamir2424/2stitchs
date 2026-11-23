# Tasks: wizard flow, pricing and order submission

Run one task at a time (Prompt 16), and review and commit after each. Every task must pass
`npx tsc --noEmit -p .`, `npm run lint` and `npm run build`, and must not change any visual design.
Tasks marked **BLOCKED** wait for the open question named; don't start them until it is answered.
Task 7 was unblocked by the owner's confirmed order flow (Requirement 12), and Task 8 by the
owner's approved confirmation. Task 10 stays blocked (Q3, production delivery).

Customer order flow: wizard, then customer details (full name, email, phone: all required), then
review on the summary, then "SUBMIT ORDER". An order request, not a payment checkout.

The step order (requirement 1), the waistcoat condition (requirement 2), the client side of the
pants branch (requirement 3) and the measurement screens (requirement 4) are already implemented
and verified (see design.md, "What already exists"). Tasks 1 and 9 recheck them; none rebuilds them.

- [x] 1. Share the step rules between client and server
  - Move `isStepActive`, `activeSteps` and `isStepComplete` unchanged from `WizardContext.tsx` to
    `src/lib/selections.ts`, and import them in `WizardContext.tsx`.
  - Add `isCompleteSelections()` and `parseCompleteSelections()` (design §1), including dropping
    `monogramStyle` when `monogramText` is empty.
  - Verify: the wizard behaves as before. Walk 3-Piece and non-3-Piece, and pants YES and NO, and
    check the step counts are 27–29 (requirement 1.3; 28–30 after Task 7.2 adds the customer
    details step). Incomplete selections fail
    `parseCompleteSelections`.
  - _Requirements: 1.4–1.6, 2.2–2.4, 3.4–3.7, 4.6, 5.3_

- [x] 2. Implement `calculatePrice()` and `formatPrice()`
  - Create `src/lib/pricing.ts` (design §2), reading amounts only from `fabrics.config.ts`
    (`basePrice`, swatch `priceDelta`), `steps.config.ts` (`jacketStyle`, `waistcoat`, `waistband`,
    `cuff` deltas; `monogramStep.priceDelta`; `priceCurrency`).
  - No price literals. No VAT, shipping or discount.
  - Verify: check examples E1–E10 in design.md by hand in a temporary, uncommitted script. Writing
    permanent tests is Prompt 17.
  - _Requirements: 6.1, 6.5–6.7, 7.1–7.7_

- [x] 3. Show the real total on the summary
  - In `SummaryStep.tsx`, `PriceBlock` shows `formatPrice(calculatePrice(selections))` (design §3),
    falling back to `summaryCopy.pricePlaceholder` ("AED —") if it throws.
  - Remove `pricePlaceholderLabel` from `summary.config.ts`, and update the comments that refer to
    the placeholder.
  - Verify: with the screen 26 selections the pill reads "AED 1267.00", with "EXC. VAT" and the VAT
    note unchanged. Compare with `reference/screen_26.png`; the layout must match as before.
  - _Requirements: 6.2, 7.5, 7.7, 8.1–8.3_

- [x] 4. Order record format and parsing
  - In `src/server/orders.ts`, add the `OrderRecord` type (design §4). Make `parseOrder()` require
    `schemaVersion: 1`, a valid `customerEmail` and `parseCompleteSelections()`.
  - Keep `ProductionOrder` free of `pricing` and `customerEmail`.
  - Verify: `/admin` lists and shows a v1 fixture record. The ticket's HTML and RSC payload contain
    no total, AED or email. Invalid or incomplete fixtures show "ORDER NOT FOUND".
  - _Requirements: 10.1–10.6, 11.1–11.5_

- [x] 5. Order store write (interim, development only)
  - Add `createOrder()` to `orders.ts`: an atomic temp-file write and rename into `ORDERS_DIR`,
    returning `notConfigured` when it is unset or not absolute (design §4). Document in `README.md`
    that `ORDERS_DIR` is now also written to and that it doesn't work on Vercel.
  - Verify: a written record is read back by `getOrder()`, and the `.tmp` file is never listed.
  - _Requirements: 9.5, 9.7, 10.5_

- [x] 6. `submitOrder` server action (no UI)
  - Create `app/design/actions.ts` (design §5). It validates the selections and the customer, prices
    with `calculatePrice()` on the server, builds the record with `randomUUID` and the server time,
    and calls `createOrder()`.
  - It returns only `{ ok, orderId }` or an error code.
  - Verify with a temporary, uncommitted route:
    - valid input stores one record whose total equals E5 (1267);
    - an added client `total` field is ignored;
    - a stale waistcoat, pants YES without a fabric, a missing measurement, a bad email and an
      unset `ORDERS_DIR` each store nothing and return the right error.
  - _Requirements: 6.3, 6.4, 9.1–9.7, 9.13, 10.1–10.3_

- [x] 7. Customer details, review and submit control (owner's flow, Requirement 12; 7.1–7.3 done and committed)

  The flow: details, then review on the summary, then "SUBMIT ORDER". An **order request, not a
  payment checkout**: no payment code, fields or copy. Three sub-tasks, one commit each, in this
  order. Existing pricing (`pricing.ts`), the wizard and the summary stay as they are, and the
  existing server handling is extended, not rewritten. The new screens use existing controls and
  tokens only, with no new design direction. **Approved copy:** title "YOUR DETAILS"; subtitle (in
  sentence case, as written) "Enter your contact information so we can follow up on your suit
  order."; labels "FULL NAME", "EMAIL ADDRESS", "PHONE NUMBER"; summary caption "CUSTOMER DETAILS";
  button "SUBMIT ORDER", at the bottom of the final summary after everything the customer reviews.
  **Approved validation messages** (Task 7.2): "ENTER YOUR FULL NAME.", "ENTER A VALID EMAIL
  ADDRESS.", "ENTER A PHONE NUMBER WITH 7 TO 15 DIGITS.". **Approved submission failure messages**
  (Task 7.3): "YOUR ORDER IS INCOMPLETE. GO BACK AND CHECK EVERY STEP." and "WE COULD NOT SEND YOUR
  ORDER. PLEASE TRY AGAIN.". Q14 is resolved: no copy for these screens is open. The confirmation
  copy is approved too (Task 8).

  - [x] 7.1 Server: the phone number and shared customer validation
    - Create `src/lib/customer.ts` (design §1a): move `parseCustomerName` and `parseCustomerEmail`
      there unchanged, add `parseCustomerPhone` (assumption A8) and `parseCustomerDetails`. Update
      the imports in `src/server/orders.ts` and `app/design/actions.ts`.
    - `orders.ts`: add `customerPhone` to `OrderRecord`, require it in `parseOrder`, and keep it
      out of `ProductionOrder`.
    - `actions.ts`: accept `customer.phone`, validate with `parseCustomerDetails`, return
      `invalidCustomer` with `fields`, and store `customerPhone`. No other change to the action.
    - No UI and no visual change.
    - Verify (Node harness on the real modules, design "Testing strategy"): valid and invalid names,
      emails and phones; every missing or invalid field returns the right `fields` and stores
      nothing; a valid order stores `customerPhone`; the pricing and selection checks from Task 6
      still pass; on a production build with fixtures that include `customerPhone`, `/admin`
      renders and its HTML and RSC payload contain no email or phone; records without
      `customerPhone` show ORDER NOT FOUND.
    - _Requirements: 9.3, 9.14, 10.1, 10.7, 11.3, 12.4, 12.6, 12.14_

  - [x] 7.2 Wizard: the `customerDetails` step (implemented; the owner approved the implementation
    and the three validation messages; commit pending)
    - `steps.config.ts`: add `customerDetails` before `summary` in `wizardSteps`, the step id type
      and `customerDetailsStep` config with the approved title, subtitle and field labels
      (design §6.2).
    - `selections.ts`: `isStepComplete` gets the optional customer argument, and
      `isCompleteSelections` skips the step (design §1).
    - `WizardContext.tsx`: the customer draft, `setCustomerField`, `markSubmitted`,
      `submittedOrderId`, and `clearAll` resetting them (design §6.1).
    - New `CustomerDetailsStep.tsx`, rendered by `Wizard.tsx` (design §6.3). The subtitle is
      sentence case in the existing `text-body` style, not uppercased; no other text is added
      except the approved validation messages, which appear under a field after the customer
      leaves it invalid (requirement 12.5).
    - No change to existing steps. The summary is untouched in this sub-task.
    - Verify in a browser: the shown-step counts are 28, 29 and 30 (requirement 1.3); the step comes
      after the last measurement screen and before the summary; NEXT is disabled until all three
      fields are valid and enabled after; the details survive BACK and NEXT; nothing is in storage,
      cookies or the URL; every other step still behaves as before (the Task 1 checks pass again).
      Open the step next to screen 29 and check the inputs match its style, and that the title is
      "YOUR DETAILS", the subtitle shows in sentence case exactly as approved, the labels read
      "FULL NAME", "EMAIL ADDRESS" and "PHONE NUMBER", and the three approved messages show
      exactly as written, only after a field is left, without moving any input.
    - _Requirements: 1.1, 1.3, 1.4, 1.8, 1.9, 12.2–12.5, 12.7, 12.13_

  - [x] 7.3 Summary: review block and "SUBMIT ORDER" (implemented; the owner approved the
    implementation and the two submission failure messages; commit pending)
    - `SummaryStep.tsx`: a read-only customer-details block (design §6.4); `StepNav` gets an
      optional `nextLabel` (default "NEXT", so other steps don't change); the control submits with
      `useTransition`, sends only the selections and the three details, handles every result and
      stays disabled after success.
    - `summary.config.ts`: `customerDetails` = "CUSTOMER DETAILS" and `submitOrder` = "SUBMIT
      ORDER" (approved), plus the two approved submission failure messages (`submitFailureCopy`);
      a rejected customer detail shows the approved validation message of each failed field.
    - The "CUSTOMER DETAILS" block is the last review block, and "SUBMIT ORDER" sits below it at the
      bottom of the summary, in the button row beside BACK.
    - The existing price pill, tiles and blocks don't change.
    - Verify in a browser (against a production build with a temporary `ORDERS_DIR`): "SUBMIT
      ORDER" is enabled only with complete selections and valid details; an order stored through the
      real control matches the screen 26 total and the stored record has the details and
      `customerPhone`; a tampered client total is ignored; a double click creates one order; a
      server error (an unwritable `ORDERS_DIR`) keeps everything and allows a retry; the control
      stays disabled after success; the control is at the bottom of the summary after the
      "CUSTOMER DETAILS" block; the summary otherwise matches `reference/screen_26.png` as before.
    - _Requirements: 8.1–8.3, 9.1, 9.6–9.8, 9.11, 12.8–12.13_

  - After 7.3 alone the customer could submit but saw nothing after success. Task 8 closed that gap,
    so the order flow is complete on the customer side.

- [x] 8. Order confirmation (implemented as a refresh-safe route; owner-approved copy and behaviour; commit pending)
  - New page `app/order/[id]/confirmation/page.tsx` and `src/components/site/OrderConfirmation.tsx`
    with the approved title, message, the order reference (no label, Q15) and "START A NEW DESIGN"
    (copy in `orderConfirmation`, `src/content/pages.ts`). Design §6.5.
  - `getOrderReference()` in `src/server/orders.ts`: UUID v4 only, returns only the id or `null`.
  - `proxy.ts`: answers an unknown reference with a real HTTP 404 (Cache Components serves the
    shell with 200 otherwise).
  - `SummaryStep.tsx`: on the server's `ok`, `markSubmitted` then a full-page redirect through
    `orderConfirmationPath()` (`src/lib/order-paths.ts`). No second submission mechanism.
    `WizardContext.tsx`: `markSubmitted` only sets the id; the reducer ignores everything except
    `clearAll` while it is set. `PillLink` gained `fullReload` for START A NEW DESIGN.
  - Pricing, validation, the server action, the order store and admin are untouched.
  - Verified (design "Testing strategy"): redirect, refresh, reopen, 404s, no private data, failure
    path, one order for rapid clicks, Back/Forward, and START A NEW DESIGN.
  - _Requirements: 9.9, 9.10, 9.11, 12.12_

- [x] 9. End-to-end check (done through the temporary route; the submit and confirmation parts were
  repeated through the real controls in Tasks 7.3 and 8)
  - Walk the wizard four times: 2-Piece with pants NO, 3-Piece with pants YES, the screen 26 order
    and E6. Check each summary total against design.md.
  - Submit each order through the task 6 route (or the real control once task 7 exists), then open
    it on `/admin`. Check it against screen 27: CODE NOT ON FILE, the notes line, and no price,
    monogram or measurements.
  - Rerun the Prompt 14 security checks (unauthenticated, forged cookie, path traversal).
  - _Requirements: all_

- [ ] 10. **BLOCKED (Q3):** production order store or notification
  - Replace the internals of `createOrder`, `listOrders` and `getOrder` with the chosen database,
    email or WhatsApp delivery, keeping their signatures.
  - Add the new environment variables to `README.md`.
  - _Requirements: 9.12, 10.5_

## Not in this spec

- Tests for `calculatePrice()`. These are Prompt 17; their expected totals are E1–E10 in design.md.
- Rate limiting and CAPTCHA (Q12), accounts and saved profiles (spec §3, Phase 2), **any payment
  processing** (this is an order request), and persisting wizard state across reloads.
- Where orders go in production, and how the business sees the contact details (Task 10, Q3, Q5).
- A label for the order reference (Q15).
