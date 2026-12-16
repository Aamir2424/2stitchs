# Tasks: wizard flow, pricing and order submission

Run one task at a time (Prompt 16), and review and commit after each. Every task must pass
`npx tsc --noEmit -p .`, `npm run lint` and `npm run build`, and must not change any visual design.
Tasks marked **BLOCKED** wait for the open question named; don't start them until it is answered.
Task 7 was unblocked by the owner's confirmed order flow (Requirement 12), and Task 8 by the
owner's approved confirmation. Task 10 has owner-approved decisions (Neon PostgreSQL in Frankfurt, Prisma,
Vercel, Resend, owner and staff roles, manual review of every request) and is split into 10.0 (regression
baseline, Next.js upgrade, technical spike) and 10.1–10.6. Each sub-task stays blocked until the open
questions it names are answered.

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
    and the three validation messages; committed as `ee8b905`)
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
    implementation and the two submission failure messages; committed as `a57f17c`)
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

- [x] 8. Order confirmation (implemented as a refresh-safe route; owner-approved copy and behaviour; committed as `5c69b1a`)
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

- [ ] 10. Production storage and business operations (owner-approved decisions; specified, **nothing built**)
  Replaces the interim file store and the single-password admin. Design: §8. Requirements: 13–19.
  Owner decisions: UAE market; AED; no online payments (orders are requests, never described as paid);
  Neon PostgreSQL with Prisma, production in AWS Frankfurt (`aws-eu-central-1`), development and preview in
  a separate Neon project; Vercel functions in `fra1`, benchmarked against Singapore before launch;
  Resend email; owner and staff accounts with server-enforced roles; manual review and customer contact before
  `CONFIRMED`; prices as integer fils; UUID v4 order references.
  Rules for all sub-tasks:
  - One sub-task per commit, in order. Each passes `npx tsc --noEmit -p .`, `npm run lint` and
    `npm run build`, **and** the committed regression tests (Task 10.0a). A passing build alone is not enough.
  - **Don't change** pricing, customer validation, the `submitOrder` signature and results, the wizard, or the
    confirmation behaviour. Completed Task 7 and Task 8 work is not reopened.
  - **Transaction ownership.** `createOrder` owns the order-creation transaction. Task 10.2 writes the order,
    customer, configuration, price, first status history and audit rows. Task 10.5 extends the **same** transaction
    with the two outbox rows and registers the post-commit dispatch with `after()` in `createOrder`.
    `submitOrder` never opens a transaction or calls `after()`.
  - **No payment code or wording.** No status or email says or implies an order is paid or accepted before
    `CONFIRMED`.
  - Dependencies, accounts and the database are created by the owner or only after the owner approves them.
    The approved packages are `prisma`, `@prisma/client`, `@prisma/adapter-neon` and `resend` (Q31).
    Neon and Resend credentials are set as environment variables by the owner, never written into the repository
    or this conversation.
  - **Don't send customers to the site until 10.0–10.6 all pass**, including the UAE privacy review and the
    owner's two-factor sign-in. Release them together, like Tasks 7 and 8.
  - Tests use `node:test` and a disposable test database in the development Neon project, never production
    (design §8.14). A sub-task that needs an unanswered question stays blocked until it is answered.

  - [ ] 10.0 Prerequisites: regression baseline, Next.js upgrade and technical spike
    - [ ] 10.0a Regression suites and Next.js upgrade (first settles how `node:test` loads the TypeScript, Q29; Q31 approved)
      - Scope, in this order: (1) rebuild the deleted Task 7 and Task 8 browser checks as committed `node:test`
        files under `tests/` (the old scripts were temporary and no longer exist) and run them on the **current**
        Next.js 16.4.2 as the baseline; (2) upgrade Next.js to the latest **stable**, security-patched 16.x
        release available when this starts (never a canary), with its matching `eslint-config-next`; (3) rerun
        everything.
      - The rebuilt suites cover, at least: **Task 7**: customer name, email and phone validation (browser
        messages and server limits 100/254/30); successful submissions for E1, E3, E5 and E6 with stored totals
        699, 1397, 1267 and 1234 and normalised stored details; invalid customer and invalid selection cases sent
        directly to the server action; forged price fields ignored; failure paths (store unavailable, rejected
        details, rejected order, offline) that keep wizard data and never navigate; duplicate-click protection.
        **Task 8**: redirect to the right URL; exact approved copy and the real reference; refresh and direct
        open; real 404 for invalid, malformed, non-v4 and nonexistent references (HTML and RSC); no private data
        in HTML, RSC or any network response; Back and Forward never resubmit; START A NEW DESIGN gives a
        fresh wizard and leaves the order untouched; layout at 390, 768 and 1440 px.
      - Acceptance criteria:
        1. The baseline passes on 16.4.2 and is committed before the upgrade.
        2. After the upgrade, `package.json` pins a stable, security-patched 16.x version, `npm run dev` no longer
           reports the security advisory for it, and no breaking change was needed in application code (if one is,
           stop and report it).
        3. The complete Task 7 and Task 8 suites, `npx tsc --noEmit -p .`, `npm run lint` and `npm run build`
           all pass after the upgrade. A successful build alone does not count.
        4. The tests run only against a disposable data store and refuse to run against anything else.
      - Tests: the suites themselves, before and after the upgrade.
      - _Requirements: 19.11_
    - [ ] 10.0b Technical spike (Q30) (needs 10.0a; the owner creates the development Neon project)
      - Scope: the five questions of design §8.15, on a throwaway branch that is never merged, using the
        development project only and no real data. Findings are **reported before 10.1 starts**.
      - Acceptance criteria:
        1. Prisma 7 with `@prisma/adapter-neon` runs a query, an interactive transaction and a
           transaction-scoped advisory lock from a server action and a Route Handler through the pooled
           string. Cold-start time and connection use are recorded.
        2. The real `proxy.ts` path is tested. If Prisma cannot run there safely, it is **not** forced in:
           option A, B or C of design §8.7 is tried and its latency and effect are reported; option C is an
           owner decision.
        3. `after()` runs after the response when `createOrder` calls it inside the real server-action request
           with Cache Components on, and does not break when called outside a request (such as in a test).
        4. The Prisma 7 config file name, generator output, Node requirement and the Vercel Node version are
           recorded; `prisma migrate deploy` works through the direct string and the app through the pooled one.
        5. An unknown, malformed and non-v4 reference still return a real HTTP 404 for HTML and RSC in the
           recommended design.
        6. The report names what changes in this specification. Work stops if it needs an owner decision.
      - Tests: scripted checks for each of the five questions, run against the development project.
      - _Requirements: 14.8, 13.9_

  - [ ] 10.1 **BLOCKED (spike report 10.0b accepted; Q29 loader finding):** database schema, Neon connection and Prisma migrations
    - Scope: add the approved packages; `prisma/schema.prisma` and the first SQL migration for the tables of
      design §8.3 **except those marked 10.5** (including `order_fabrics`, the immutable fabric snapshot), the enums, the `CHECK` constraints (including the cancellation
      reason), the indexes and the append-only and immutability triggers; a server-only database client using the
      **pooled** `DATABASE_URL`; Prisma configuration using `DATABASE_URL_UNPOOLED`; `toFils`/`fromFils`; an
      `.env.example` listing variable **names** only; the migration procedure of design §8.12 stays in this
      specification (README is not changed). The bootstrap script that creates the first owner is 10.3.
    - Acceptance criteria:
      1. `prisma migrate deploy` applies cleanly to an empty database; `prisma migrate status` reports it up to
         date; the migration SQL is committed and reviewed.
      2. All 10.1 tables, enums, indexes and constraints of design §8.3 exist. Zero or negative `total_fils`, a
         currency other than `AED`, a duplicate order reference, an order child row without an order, and a
         `CANCELLED` history row without a reason are rejected by the database.
      3. `UPDATE` or `DELETE` on the snapshot tables (customer, configuration, **fabrics**, price), history, notes and
         audit tables is rejected by the database; the only mutable order columns are the four named in §8.3.
         `order_fabrics` has one `JACKET` and one `PANTS` row per order at most, and stores the fabric id, code
         (nullable), name, swatch id, swatch label and asset key.
      4. `toFils` and `fromFils` behave as in design §8.4: `toFils(699)` is 69900; it throws for 0, a negative
         number, a fraction of a fil, `NaN` and `Infinity`; `fromFils` returns the original dirhams.
      5. **All existing pricing examples are tests.** For E1–E8 the test checks the total from `calculatePrice()`
         (699, 957, 1397, 738, 1267, 1234, 898, 699) and that `toFils` gives integer fils (69,900; 95,700; 139,700;
         73,800; 126,700; 123,400; 89,800; 69,900). E9 (2-Piece with a waistcoat) and E10 (3-Piece with no
         waistcoat) are tested to throw `PricingError`. No value is new or changed.
      6. The deployed runtime reads only `DATABASE_URL`. The code does not read `DATABASE_URL_UNPOOLED`; the Prisma
         CLI config does. If `DATABASE_URL` is missing the store reports `notConfigured` and nothing throws
         unhandled.
      7. No secret is in the repository (`.env*` is ignored; a search for connection-string patterns finds none)
         or in the client bundle; no variable uses `NEXT_PUBLIC_`.
      8. The test setup refuses to run against a database that is not named as a test database.
    - Tests (`node:test`): migration from empty and a second run; constraint and trigger rejections (including
      updating or deleting an `order_fabrics` row); `toFils` and
      `fromFils` cases; the pricing examples above; a missing-variable start; the secret scan; the test-database
      guard.
    - _Requirements: 13, 19.1, 19.2, 19.5_

  - [ ] 10.2 **BLOCKED (needs 10.1):** persistent PostgreSQL order storage (core transaction, no email)
    - Scope: replace the internals of `createOrder`, `listOrders`, `getOrder` and `getOrderReference` in
      `src/server/orders.ts` with Prisma, keeping their signatures and result shapes (design §8.6, §8.7). `createOrder`
      owns one transaction (`insertOrder`) that writes the **order, the customer snapshot, the configuration snapshot
      (ids and labels), the fabric snapshot (`order_fabrics`: a `JACKET` and a `PANTS` row with fabric id, fabric code,
      fabric name, swatch id, swatch label and asset key, copied from the fabric configuration on the server), the
      price snapshot, the initial `NEW_REQUEST` status-history row and the `ORDER_SUBMITTED` audit row**, and the
      duplicate check of Requirement 14.12. **It writes no outbox rows and registers no
      `after()` dispatch; those are Task 10.5.** The first history row is written by the system and does not depend
      on Task 10.4 or on any transition control. `app/design/actions.ts` and the confirmation route keep working
      unchanged, and `ProductionOrder` (the ticket data) gains only additive fields for the stored fabric and display
      snapshots, still with no price, email or phone; the real 404 uses the mechanism the spike chose. Remove
      `ORDERS_DIR` and the file store. The legacy admin check (`requireAdminSession`) stays until 10.3.
    - Acceptance criteria:
      1. A valid submission stores one `orders` row (`NEW_REQUEST`), one customer row, one configuration row (ids
         and labels), two fabric rows (`JACKET`, `PANTS`), one price row (`total_fils` = `toFils(calculatePrice(selections))`, `AED`, VAT not included),
         one history row (`null` → `NEW_REQUEST`, actor system) and one audit row, in one transaction. The browser
         receives that UUID v4 reference.
      2. If any insert fails (forced after the second insert), nothing is stored, the result is `unavailable`, and
         the wizard keeps its data.
      3. The stored snapshot holds both ids and labels. After the catalogue is changed in a test (a fabric renamed,
         a style label changed, an option removed), the order still renders the original labels, and its price and
         currency are unchanged.
      3a. **Fabric snapshot.** For a YES order (a different pants fabric) and a NO order, `order_fabrics` holds the
         jacket and pants fabric id, fabric code (`null` where none is on file), fabric name, swatch id, swatch label
         and asset key as they were in the catalogue at submission; for NO the `PANTS` row copies the jacket row and
         sets `same_as_jacket`. The rows are written in the same transaction (a forced failure after the fabric insert
         leaves nothing). After the catalogue is changed in a test (a fabric family and swatch renamed, a fabric code
         added or changed, the swatch removed, the swatch's asset mapping changed), an **old order still renders the
         original fabric names, swatch label, code and image key** from the stored rows, and the order's total, fils
         and currency are unchanged. Rendering reads no fabric configuration.
      4. All existing results and messages are unchanged: `invalidOrder`, `invalidCustomer` with `fields`,
         `unavailable`; a browser-supplied price or total is ignored. For each of E1–E8 the stored `total_fils` equals
         the example's total ×100 (69,900; 95,700; 139,700; 73,800; 126,700; 123,400; 89,800; 69,900). E9 and E10
         return `invalidOrder` and store **nothing**.
      5. The reference is a UUID v4 (format test), unique across 20 concurrent submissions of different orders, and
         holds no personal data. The client double-click protection still gives one order for one click burst.
      6. A repeated identical submission inside the duplicate window (same email and same selections, including two
         concurrent requests) creates one order and returns the same reference; outside the window, or with different
         selections or email, it creates a new order.
      7. `getOrderReference` selects only the reference. `/order/[id]/confirmation` shows the exact approved copy
         and the reference after a refresh and a direct open; invalid, malformed, non-v4 and nonexistent references
         return a real HTTP 404 (HTML and RSC); no response contains customer details, measurements, selections,
         price, status or timestamps.
      8. The admin ticket and list return the same data as before (no price, email or phone). An unreadable snapshot
         appears as unreadable, not missing.
      9. With the database unreachable, submission shows the existing "WE COULD NOT SEND YOUR ORDER. PLEASE TRY
         AGAIN." message and the confirmation route returns 404, with no stack trace or connection detail in any
         response.
      10. `app/design/actions.ts` still calls `createOrder` and does not call `after()` or start a transaction.
    - Tests: the committed Task 7 and Task 8 suites against the database (existing behaviour unchanged);
      persistence of every table; rollback; historical snapshot after catalogue change; UUID v4 and uniqueness;
      duplicate protection; E1–E10 snapshot values; privacy scans of HTML and RSC; unreachable-database run;
      `EXPLAIN` of the confirmation query.
    - _Requirements: 13, 14.1–14.4, 14.6–14.12, 15.1, 15.2_

  - [ ] 10.3 **BLOCKED (Q34; Q32 defaults; needs 10.2):** owner and staff authentication and authorization
    - Scope: individual accounts, database sessions and roles (design §8.9) by extending
      `src/server/admin-auth.ts`; `requirePermission()` and the permission map; sign-in and sign-out actions; staff
      management and business-settings **actions** (the pages are 10.4); audit events; the command-line script that
      creates the first `OWNER`; the temporary-password flow and forced password change; owner two-factor
      authentication; the 8-hour absolute and 30-minute idle limits; retiring `ADMIN_PASSWORD_HASH`. `getOrder`
      and `listOrders` change from the shared-password check to `requirePermission("orders:read")`.
    - Acceptance criteria:
      1. A password in the existing hash format verifies; wrong, empty and over-long passwords fail in constant time
         with one generic message after the delay; repeated failures lock the account temporarily; each is audited.
      2. The session cookie is `HttpOnly`, `Secure` in production, `SameSite=Strict`, `Path=/admin`; the database
         stores only a keyed hash of the token; a forged, expired, revoked or tampered cookie is refused.
      3. A session ends at eight hours absolute and after 30 minutes idle; a request after either is refused and the
         user must sign in again.
      4. Deactivating an account, changing its role or its password revokes its sessions: the next request is
         refused.
      5. For **every permission** in Requirement 16.2, `OWNER` is allowed and `STAFF` is refused where the table
         says No, through the function **and** through a direct server-action POST without the UI.
      6. A request with no session, or with a session for an inactive account, cannot read any order data.
      7. Only an `OWNER` can create a staff account, deactivate one, or initiate a password reset. A reset creates a
         one-time temporary password shown once, stores only its hash, and revokes sessions. The staff member's next
         sign-in can only change the password; every other action is refused by the server until they do. The temporary
         password is never in an email, a log or a response other than the one shown to the owner.
      8. In production, an `OWNER` without two-factor enrolment cannot reach any admin function except enrolment, and
         a correct code is required at every sign-in. Recovery codes work once.
      9. The last active `OWNER` cannot be deactivated or demoted, including by two simultaneous requests.
      10. No default or shared credential exists; the bootstrap script reads the password from standard input,
          uses the direct string only from the maintainer's terminal, and writes nothing to logs or history.
      11. Admin access fails closed when the database or `ADMIN_SESSION_SECRET` is missing, and `ADMIN_PASSWORD_HASH`
          no longer grants access.
      12. Audit events exist for sign-in (success and failure), sign-out, account creation, deactivation, resets,
          two-factor changes, role and setting changes, and carry no customer details. Only an `OWNER` can read them.
    - Tests: permission matrix over both roles and every permission; real-database integration tests; forged-cookie,
      expired, idle and revoked-session checks; direct POST of each server action as anonymous, `STAFF` and `OWNER`;
      forced-password-change gating; two-factor enrolment and recovery; concurrent last-owner test; cookie attribute
      check in a production build.
    - _Requirements: 16, 19.7_

  - [ ] 10.4 **BLOCKED (Q21 dashboard copy and layout; Q19 field list; needs 10.3):** admin order-management dashboard
    - Scope: the pages and actions of design §8.10: order list with status filter and paging; order detail with
      customer contact details, historical configuration, measurements, price from fils, notes, status history with
      cancellation reasons, and (after 10.5) notification state; change status through the validated transition
      function (design §8.8) with a required reason for cancellation; add internal note; link to the existing production
      ticket, which now renders its fabrics from the stored fabric snapshot (no visual change); `OWNER`-only staff, settings (business notification recipients and essential business contact details
      only) and audit pages. **Before building, the layout and copy are proposed to the owner for approval** (Q21); they
      use existing tokens and components. No pricing, fabric or product-configuration editing.
    - Acceptance criteria:
      1. A signed-in `OWNER` or `STAFF` sees every order, its contact details, measurements and price on the detail
         view; an anonymous visitor sees none of it, in the HTML, the RSC payload or any network response.
      2. The workflow is exactly Requirement 15.4. Only allowed next statuses are offered, and the server rejects
         every other transition (tested for all 9 × 9 pairs), including a forged request and a repeat of the
         current status. `DELIVERED` and `CANCELLED` allow nothing.
      3. `CONFIRMED` is reachable only through `UNDER_REVIEW` and `CUSTOMER_CONTACTED`; no order is accepted
         automatically.
      4. Cancelling requires a reason (1 to 500 characters after trimming). A cancellation without one is rejected by
         the server and the database. The reason is saved in the history row and shown on the detail view.
      5. A status change writes the order update, one history row (previous status, new status, actor, server time,
         reason when cancelling) and one audit event in one transaction. Two users changing the same order at once: one
         succeeds, the other sees the current status and nothing is written for the loser.
      6. Adding a note records author and time and cannot be edited or deleted; note text is displayed escaped.
      7. `STAFF` cannot open or act on the staff, settings or audit pages; `OWNER` can. The server enforces it.
      8. The detail view and ticket render from the historical snapshot after the catalogue is changed in a test.
         Specifically, an old order still shows its original fabric names, swatch labels, fabric codes (or "CODE NOT ON
         FILE" where it was `null`) and images, read from `order_fabrics` and `display`, after a fabric is renamed or
         removed, a code is changed, or an asset mapping changes. The ticket no longer looks fabrics up in config.
      9. The production ticket (`/admin?order=<id>`) still shows no price, email, phone, monogram or measurements.
      10. Pages are `noindex` and `no-store`; the shell contains no order data; nothing says or implies payment.
      11. The list stays fast with 10,000 seeded orders (uses the indexes) and is usable at 390, 768 and 1440 px.
    - Tests: order filtering; detail access for both roles and for anonymous requests; the 81-pair transition test;
      valid and invalid transitions through the UI and a forged request; cancellation reasons; concurrency; server-side
      authorization of every action; privacy scan of anonymous responses; historical rendering after a catalogue
      change (names, codes, images) in the detail view and the ticket; ticket regression against its screenshot (no
      visual change);
      `EXPLAIN` on the list query; responsive checks.
    - _Requirements: 15, 17_

  - [ ] 10.5 **BLOCKED (Q21 email layout and copy; Q24 scheduler; Q35 abuse mechanism and thresholds; needs 10.2 and 10.4):** transactional email, outbox and submission abuse protection
    - Scope: a migration for the 10.5 tables (outbox, attempts, circuit state, rate-limit counters); **extend
      `createOrder`'s existing transaction** to insert the two outbox rows (`CUSTOMER_ACK`, `BUSINESS_NEW_ORDER`), and
      call `after()` **from `createOrder`, after the transaction has committed** (not from `submitOrder`); the
      dispatcher with claiming, backoff, attempt records and idempotency keys; Resend sending; the protected retry
      endpoint; the two emails (English); the non-production sending guard; global send limits and the circuit
      breaker; per-IP and per-email submission limits and bot protection that keep `submitOrder`'s signature (design
      §8.11). The wording and layout come from Q21 and are approved before they are built, not invented.
    - Acceptance criteria:
      1. A stored order has exactly two outbox rows, written in the **same transaction** as the order. If the order
         insert (or the second outbox insert) is forced to fail, **neither** the order nor any outbox row exists. If it
         commits, both rows exist.
      2. `after()` is registered only after the commit succeeds; a rolled-back order registers nothing. A repeated
         submission returned by the duplicate check writes no new outbox rows.
      3. A Resend failure (forced) leaves the order stored, the confirmation page working and the submission result
         `ok`; the row is retried with the approved backoff, each attempt is recorded, and after the last attempt the
         row is `FAILED` and visible.
      4. Two dispatchers started together send each row once (row claim). Every retry carries the outbox id as the
         idempotency key. A worker killed mid-send is recovered after the lease expires.
      5. Email contents: the customer email shows the order reference and says the request was received, not accepted
         or paid; the business email shows the reference, the submission time and the dashboard link. Neither contains
         name, email, phone, measurements, configuration selections or price, and no subject contains personal data.
         The link needs a signed-in session.
      6. The retry endpoint answers 401 without the correct `CRON_SECRET`.
      7. Outside production no email reaches a real address (suppressed or allow-listed), verified in a preview build.
      8. Global per-hour and per-day caps hold rows (they are not dropped or failed). After the configured consecutive
         failures the breaker opens and nothing is sent; after the cool-down one probe decides; the dashboard shows
         "sending paused"; orders are still stored.
      9. Per-IP and per-email submission limits reject excess requests with the existing `unavailable` result; bot
         protection rejects a request without a valid proof; neither changes the signature or the results of
         `submitOrder` for a normal customer. A mechanism that needs a visible element is not built without owner
         approval.
      10. The API key, recipients, IP addresses and message bodies are absent from logs and responses.
      11. A permanent 4xx error (invalid sender) goes to `FAILED` without retrying.
    - Tests: **outbox atomicity** (forced failure at each insert); **idempotency** (duplicate request, repeated
      dispatch, same key on retry); **retries** with a fake clock; **suppression** in non-production; **failure
      isolation** (Resend down, breaker open, caps reached: order and confirmation unaffected); concurrency; a send to
      a Resend test inbox from the verified domain; log scan; endpoint authorization; rate-limit and bot-protection
      behaviour.
    - _Requirements: 14.5, 14.12, 18, 19.8_

  - [ ] 10.6 **BLOCKED (Q23 privacy review; Q24; Q33 backups; Q35; needs 10.0–10.5):** production deployment, backups and security verification
    - Scope: the environment variable inventory and scopes (design §8.12); the production Neon project in Frankfurt
      and its credentials; Vercel functions in `fra1`; the migration run on production; the independent encrypted
      backups and the restore procedure and drill; the Frankfurt versus Singapore benchmark; the structured logging
      events; the deployment verification checklist; database-role hardening (*proposal*); a launch checklist for Q23,
      Q33, Q35 and Q36 (real fabric codes supplied before launch, so launch orders carry them).
    - Acceptance criteria:
      1. Every variable in the design table is set in exactly the right scopes. No production credential exists in
         Preview or Development. `DATABASE_URL_UNPOOLED` is absent from every deployed scope. A preview deployment
         cannot reach the production database (verified by attempting it).
      2. The migration procedure runs end to end on preview, then production, with a recorded restore point; a migration
         is not applied by the build.
      3. The Neon plan and restore history are the ones the owner approved (Launch recommended; seven days if
         available). **Independent encrypted backups** exist outside Neon. Restore drills from Neon's history and from an
         independent backup both succeed, with their durations recorded and approved by the owner.
      4. The region benchmark (Frankfurt/`fra1` against Singapore/`sin1`) is run and recorded for submission, the
         confirmation lookup and the admin list and detail pages. The owner has chosen the region from the results;
         no document claims Frankfurt is guaranteed to be fastest.
      5. **The UAE privacy and data-transfer review is complete** and its outcome is recorded (Q23). No document, page
         or email claims compliance beyond what the review states. Without it, launch is blocked.
      6. Abuse protections are on and tested in production: per-IP and per-email limits, bot protection, duplicate
         protection, global email limits and the circuit breaker.
      7. Owner two-factor sign-in is enforced in production; admin sessions are 8 hours absolute and 30 minutes idle.
      8. The deployment checklist in design §8.12 passes on preview and on production, including a real order, a
         refresh-safe confirmation, real 404s, privacy of public responses, both roles, both emails, forced email failure
         and retry, and cookie flags over HTTPS.
      9. Logs contain events and ids but no personal data or secrets (sample reviewed).
      10. Next.js is on the stable, security-patched 16.x chosen in 10.0a, and the Task 7 and Task 8 suites pass on the
          production build.
      11. A rollback is rehearsed: promote the previous deployment and confirm the schema still works with it
          (backward-compatible migrations).
      12. Fabric codes (Q36): the real codes are in config before launch, so launch orders carry them in their
          fabric snapshot, or the owner has accepted in writing that orders placed without a code show "CODE NOT ON
          FILE" permanently.
    - Tests: the production security checks of the checklist, run by the person deploying; secret scan of the production
      build; header and cookie inspection over HTTPS; environment separation attempts; the restore drills; the benchmark;
      the Task 7 and Task 8 suites against the preview deployment.
    - _Requirements: 19, 16.8_

## Not in this spec

- Tests for `calculatePrice()`. These are Prompt 17; their expected totals are E1–E10 in design.md.
- Customer accounts and saved profiles (spec §3, Phase 2), **any payment
  processing** (this is an order request), and persisting wizard state across reloads. Rate limiting,
  bot protection and duplicate protection (Q12, Q25, Q26) are part of Task 10.2, 10.5 and 10.6.
- Online payments (a later phase), customer emails on status changes, customer accounts, Resend
  delivery webhooks, editing prices, fabrics or product configuration in the dashboard, and a
  client-supplied submission token (Q26 is solved on the server instead).
- How the tailor receives measurements and the monogram if they have no account (Q5).
- A label for the order reference (Q15).
