"use client";

import { useId, useRef, useState, useTransition } from "react";
import { submitOrder } from "@/app/design/actions";
import { MeasurementsBlock, MonogramBlock, phoneValue, SummaryGrid, summaryColumns, summaryGridWidth, TextBlock } from "@/src/components/summary/SummaryGrid";
import { customerDetailsStep } from "@/src/config/steps.config";
import { submitFailureCopy, summaryCopy, summaryLayout as L, vatNote } from "@/src/config/summary.config";
import { monogramFontVariables } from "@/src/fonts/monogram";
import { parseCustomerDetails, type CustomerDraft, type CustomerField } from "@/src/lib/customer";
import { StepNav, StepTitle, trackLabel, trackWide } from "./StepChrome";
import { phoneBody, phoneLabel } from "./tracking";
import { calculatePrice, formatPrice, PricingError } from "@/src/lib/pricing";
import { orderConfirmationPath } from "@/src/lib/order-paths";
import { isCompleteSelections } from "@/src/lib/selections";
import { useWizard, type WizardSelections } from "./WizardContext";

type Props = {
  onBack: () => void;
  canGoBack: boolean;
  /** Move keyboard focus to the title when the step appears (not on first page load). */
  focusTitle?: boolean;
};

/** Why the last submission didn't store an order (the server's result, or a failed request). */
type Failure = { kind: "invalidOrder" | "unavailable" } | { kind: "invalidCustomer"; fields: CustomerField[] };

/**
 * Screen 26: every choice the customer made, read from WizardContext. Steps that weren't shown
 * (the waistcoat unless 3-Piece, the pants fabric picker after NO) have no tile.
 * The total comes from calculatePrice(), the same function the server uses at submission.
 *
 * The last review block shows the customer's details, and "SUBMIT ORDER" (the pill NEXT uses on
 * other steps) sends the order to the submitOrder server action (requirement 12). Only the
 * selections and the three details are sent; the server validates them again and calculates the
 * price itself. On failure nothing is cleared and nothing navigates. On success the server's order
 * id is recorded (which freezes this wizard) and the page is replaced by the order confirmation,
 * /order/<id>/confirmation (Task 8).
 *
 * Below 1280px the tiles are three to a row (two on phones; SummaryGrid) and the price block
 * follows them; on phones it is full width and the review blocks stack in one column.
 */
export default function SummaryStep({ onBack, canGoBack, focusTitle }: Props) {
  const titleId = useId();
  const { selections, pantsFabric, customer, submittedOrderId, markSubmitted } = useWizard();
  const note = selections.tailorNote?.trim();

  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<Failure | null>(null);
  // Set synchronously on the first click, so a second click in the same tick can't send again.
  const sending = useRef(false);

  const ready = isCompleteSelections(selections) && parseCustomerDetails(customer).ok;
  const submitted = submittedOrderId !== undefined;
  const canSubmit = ready && !pending && !submitted;

  function submit() {
    if (!canSubmit || sending.current) return;
    sending.current = true;
    setFailure(null);
    startTransition(async () => {
      try {
        // The selections and the three details only: no price, total or delta is sent.
        const result = await submitOrder({
          selections,
          customer: { name: customer.name, email: customer.email, phone: customer.phone },
        });
        if (result.ok) {
          // Stays "sending" for good: the order is stored, and it must not be sent twice.
          markSubmitted(result.orderId);
          // A full page load, not a client-side navigation: Next keeps a page's state alive after
          // you navigate away from it, so Back or a later visit to /design could show this
          // finished order again. Replacing the document discards it, and replacing the history
          // entry means Back leaves the wizard instead of returning to a sent order.
          window.location.replace(orderConfirmationPath(result.orderId));
          return;
        }
        setFailure(result.error === "invalidCustomer" ? { kind: "invalidCustomer", fields: result.fields } : { kind: result.error });
      } catch {
        // The request itself failed (network): nothing is known to be stored, so allow a retry.
        setFailure({ kind: "unavailable" });
      }
      sending.current = false;
    });
  }

  return (
    // No side padding: the price block's right edge is measured from the page edge (81px).
    <section className={`${monogramFontVariables} flex flex-col items-center pb-10 max-md:px-4 md:max-xl:px-8`}>
      <div className="max-md:mt-6!" style={{ marginTop: L.titleTop }}>
        <StepTitle id={titleId} autoFocus={focusTitle}>
          {summaryCopy.title}
        </StepTitle>
      </div>

      <div className="relative w-full max-w-[1440px] max-xl:min-h-0!" style={{ minHeight: priceBottom() - L.titleTop - L.titleBoxHeight }}>
        <SummaryGrid
          selections={selections}
          pantsFabric={pantsFabric}
          variant="summary"
          marginTop={L.gridTop - (L.titleTop + L.titleBoxHeight)}
        />
        <PriceBlock total={totalText(selections)} />
      </div>

      <div className="mx-auto flex flex-col max-md:w-full!" style={{ width: summaryGridWidth, maxWidth: "100%", marginTop: L.detailsTop, gap: 32 }}>
        <MonogramBlock selections={selections} />
        {note && (
          <TextBlock caption={summaryCopy.tailorNote}>
            <p className={`whitespace-pre-line text-button text-burgundy uppercase ${phoneBody}`}>{note}</p>
          </TextBlock>
        )}
        <MeasurementsBlock selections={selections} />
        {/* The last review block (requirement 12.8). Not in SummaryGrid: that is shared with the
            admin ticket, which must never show contact details. */}
        <CustomerBlock customer={customer} />
      </div>

      <StepNav
        onBack={onBack}
        onNext={submit}
        canGoBack={canGoBack && !pending}
        canGoNext={canSubmit}
        nextLabel={summaryCopy.submitOrder}
        nextBusy={pending}
      />
      {failure && (
        <p role="alert" className={`${trackLabel} mt-4 flex max-w-[657px] flex-col items-center px-4 text-center text-caption text-maroon ${phoneLabel}`}>
          {failureLines(failure).map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/** The customer's name, email address and phone number, as they will be stored (trimmed, email lower-cased). */
function CustomerBlock({ customer }: { customer: CustomerDraft }) {
  const parsed = parseCustomerDetails(customer);
  const shown: CustomerDraft = parsed.ok
    ? parsed.value
    : { name: customer.name.trim(), email: customer.email.trim(), phone: customer.phone.trim() };
  return (
    <TextBlock caption={summaryCopy.customerDetails}>
      <dl className="grid gap-y-4 md:max-xl:grid-cols-3! max-md:grid-cols-1!" style={{ gridTemplateColumns: summaryColumns, columnGap: L.columnGap }}>
        {customerDetailsStep.fields.map((field) => (
          <div key={field.id} className="min-w-0">
            <dt className={`${trackLabel} text-caption text-ink ${phoneLabel}`}>{field.label}</dt>
            {/* Shown as entered (not uppercased); a long address wraps instead of overflowing. */}
            <dd className={`${trackLabel} text-label text-ink [overflow-wrap:anywhere] ${phoneValue}`}>{shown[field.id]}</dd>
          </div>
        ))}
      </dl>
    </TextBlock>
  );
}

/** The message lines for a failed submission: the approved field messages, or the proposed wording. */
function failureLines(failure: Failure): string[] {
  if (failure.kind === "invalidCustomer") return failure.fields.map((field) => customerDetailsStep.errors[field]);
  return [submitFailureCopy[failure.kind]];
}

/** Bottom of the price block, from the top of the content area. */
function priceBottom() {
  return L.price.top + 13.16 + L.price.pillTop + 42 + L.price.noteTop + 10.36;
}

/**
 * The formatted total, or the "AED —" placeholder if the selections can't be priced. NEXT never
 * reaches the summary with incomplete selections; the server re-prices every order anyway.
 */
function totalText(selections: WizardSelections): string {
  try {
    return formatPrice(calculatePrice(selections));
  } catch (error) {
    if (error instanceof PricingError) return summaryCopy.pricePlaceholder;
    throw error;
  }
}

/** TOTAL PRICE pill, EXC. VAT and the VAT note (screen 26). Right edge on the 81px gutter. */
function PriceBlock({ total }: { total: string }) {
  const P = L.price;
  return (
    <div
      // Below 1280px: in the flow under the tiles, centred (full width on phones).
      className="absolute right-gutter flex w-cta flex-col items-center max-xl:static max-xl:mx-auto max-xl:mt-8 max-md:w-full"
      style={{ top: P.top - L.titleTop - L.titleBoxHeight }}
    >
      <p className={`${trackLabel} text-center text-caption text-ink ${phoneLabel}`}>{summaryCopy.totalPrice}</p>
      <div
        className="relative flex h-control w-cta items-center justify-center rounded-control bg-burgundy text-paper max-md:mt-2! max-md:h-12 max-md:w-full"
        style={{ marginTop: P.pillTop }}
      >
        <span className={`${trackWide} text-button max-md:pl-[0.15em] max-md:text-[16px] max-md:tracking-[0.15em]`}>{total}</span>
        <span
          className={`${trackLabel} absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-fine whitespace-nowrap ${phoneLabel} max-md:tracking-[0.1em]`}
          style={{ left: `calc(100% - ${P.excVatRight}px)` }}
        >
          {summaryCopy.excVat}
        </span>
      </div>
      <p className={`${trackLabel} text-center text-fine whitespace-nowrap text-ink ${phoneLabel} max-md:mt-2! max-md:whitespace-normal`} style={{ marginTop: P.noteTop }}>
        {vatNote}
      </p>
    </div>
  );
}
