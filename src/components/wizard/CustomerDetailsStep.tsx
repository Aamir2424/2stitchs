"use client";

import { useId, useState } from "react";
import { measurementLayout } from "@/src/config/measurements.config";
import { customerDetailsStep } from "@/src/config/steps.config";
import { customerLimits, parseCustomerDetails, type CustomerDraft, type CustomerField } from "@/src/lib/customer";
import { StepNav, StepTitle, trackLabel, trackWide } from "./StepChrome";
import { phoneBody, phoneInput, phoneLabel, phoneStepTop } from "./tracking";

type Props = {
  customer: CustomerDraft;
  onChange: (field: CustomerField, value: string) => void;
  onNext: () => void;
  onBack: () => void;
  canGoNext: boolean;
  canGoBack: boolean;
  /** Move keyboard focus to the title when the step appears (not on first page load). */
  focusTitle?: boolean;
};

const C = customerDetailsStep;
/** The screen 29 profile inputs: width, height, label spacing and the gap between fields. */
const P = measurementLayout.profile;
/** Height of one text-caption line (9.4px x 1.4), the room kept for a field's message. */
const MESSAGE_LINE = 13.16;
/** The message row sits inside the screen 29 gap between an input and the next label. */
const MESSAGE_GAP = (P.fieldGap - MESSAGE_LINE) / 2;

/**
 * Customer details (requirement 12): full name, email address and phone number, all required.
 * Looks like the screen 29 profile screen (caption label above a burgundy pill). What counts as
 * valid is decided only by src/lib/customer.ts, the same rules the server applies; here it enables
 * NEXT and marks a field once the customer has left it. The values live in WizardContext, so they
 * survive BACK and NEXT.
 */
export default function CustomerDetailsStep({ customer, onChange, onNext, onBack, canGoNext, canGoBack, focusTitle }: Props) {
  const titleId = useId();
  const [touched, setTouched] = useState<Partial<Record<CustomerField, boolean>>>({});

  const result = parseCustomerDetails(customer);
  const failing: readonly CustomerField[] = result.ok ? [] : result.fields;

  return (
    <section className={`flex flex-col items-center px-4 pb-10 ${phoneStepTop}`} style={{ paddingTop: measurementLayout.titleTop }}>
      <StepTitle id={titleId} autoFocus={focusTitle}>
        {C.title}
      </StepTitle>
      {/* Sentence case, as approved: the existing text-body style, not uppercased. */}
      <p className={`${trackLabel} max-w-[657px] text-center text-body text-ink ${phoneBody}`} style={{ marginTop: C.layout.subtitleTop }}>
        {C.subtitle}
      </p>

      {/* No submit button: the order is submitted from the summary (Task 7.3). */}
      <form
        noValidate
        aria-labelledby={titleId}
        onSubmit={(e) => e.preventDefault()}
        className="flex flex-col max-md:mt-6! max-md:w-full! max-md:gap-1!"
        style={{ marginTop: C.layout.fieldsTop, width: P.inputWidth, maxWidth: "100%", gap: MESSAGE_GAP }}
      >
        {C.fields.map((field) => (
          <DetailsField
            key={field.id}
            field={field}
            value={customer[field.id]}
            message={touched[field.id] && failing.includes(field.id) ? C.errors[field.id] : ""}
            onChange={(value) => onChange(field.id, value)}
            onBlur={() => setTouched((t) => ({ ...t, [field.id]: true }))}
          />
        ))}
      </form>

      <StepNav onBack={onBack} onNext={onNext} canGoBack={canGoBack} canGoNext={canGoNext} />
    </section>
  );
}

type FieldProps = {
  field: (typeof customerDetailsStep.fields)[number];
  value: string;
  /** The message to show, or "" when the field is fine or hasn't been left yet. */
  message: string;
  onChange: (value: string) => void;
  onBlur: () => void;
};

/** A caption label above a burgundy pill input, with a row kept free for the field's message. */
function DetailsField({ field, value, message, onChange, onBlur }: FieldProps) {
  const id = useId();
  const messageId = useId();
  return (
    <div className="flex flex-col items-center">
      <label htmlFor={id} className={`${trackLabel} text-center text-caption text-ink ${phoneLabel}`}>
        {field.label}
      </label>
      <div
        className="w-full overflow-hidden rounded-control bg-burgundy focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-ink max-md:mt-2! max-md:h-12!"
        style={{ height: P.inputHeight, marginTop: P.labelGap }}
      >
        <input
          id={id}
          name={field.id}
          type={field.type}
          autoComplete={field.autoComplete}
          autoCapitalize={field.autoCapitalize}
          autoCorrect="off"
          spellCheck={false}
          maxLength={customerLimits[field.id]}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          aria-required="true"
          aria-invalid={message !== "" || undefined}
          aria-describedby={messageId}
          className={`${trackWide} h-full w-full min-w-0 bg-transparent px-6 text-center text-button text-paper caret-paper outline-none ${phoneInput} max-md:px-4 max-md:pl-[calc(1rem+0.15em)]`}
        />
      </div>
      <p
        id={messageId}
        aria-live="polite"
        // Phones: 12px, and the row grows when a message wraps.
        className={`${trackLabel} text-center text-caption text-maroon ${phoneLabel} max-md:mt-1! max-md:h-auto! max-md:min-h-[1.4em]`}
        style={{ marginTop: MESSAGE_GAP, height: MESSAGE_LINE }}
      >
        {message}
      </p>
    </div>
  );
}
