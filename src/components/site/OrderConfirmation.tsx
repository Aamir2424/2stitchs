import { PillLink } from "@/src/components/site/PageParts";
import { StepTitle, trackLabel, trackWide } from "@/src/components/wizard/StepChrome";
import { phoneBody, phoneStepTop } from "@/src/components/wizard/tracking";
import { measurementLayout } from "@/src/config/measurements.config";
import { orderConfirmation as C } from "@/src/content/pages";

/**
 * The order confirmation: the owner-approved title and message, the order reference, and START A
 * NEW DESIGN. It shows nothing else: no details, measurements or price, and no promise beyond the
 * approved message. It receives only the reference (an id), never an order.
 */
export default function OrderConfirmation({ reference }: { reference: string }) {
  return (
    <section className={`flex flex-col items-center px-4 pb-10 ${phoneStepTop}`} style={{ paddingTop: measurementLayout.titleTop }}>
      <StepTitle id="order-confirmation-title">{C.title}</StepTitle>
      {/* Sentence case, as approved: the existing text-body style, not uppercased. */}
      <p className={`${trackLabel} max-w-[657px] text-center text-body text-ink ${phoneBody}`} style={{ marginTop: C.layout.messageTop }}>
        {C.message}
      </p>
      {/* The reference exactly as stored (not uppercased); one click selects it to copy. */}
      <p
        // Phones: 16px, less tracking, so the 36-character reference takes two lines.
        className={`${trackWide} max-w-[657px] text-center text-subheading text-maroon select-all [overflow-wrap:anywhere] max-md:mt-8! max-md:pl-[0.1em] max-md:text-[16px] max-md:leading-[1.6] max-md:tracking-[0.1em]`}
        style={{ marginTop: C.layout.referenceTop }}
      >
        {reference}
      </p>
      {/* A full page load: a new design always starts from a brand-new, empty wizard. */}
      <div className="max-md:mt-8! max-md:w-full" style={{ marginTop: C.layout.buttonTop }}>
        <PillLink href={C.newDesignHref} fullReload>
          {C.newDesignLabel}
        </PillLink>
      </div>
    </section>
  );
}
