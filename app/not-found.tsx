import type { Metadata } from "next";
import { PillLink, SectionHeading } from "@/src/components/site/PageParts";
import { phoneBody } from "@/src/components/wizard/tracking";
import { measurementLayout } from "@/src/config/measurements.config";
import { notFoundPage as C, orderConfirmation } from "@/src/content/pages";

export const metadata: Metadata = { title: "Page not found | 2Stitchs" };

/**
 * The site's 404 page, inside the root layout (header and promo strip). Next.js shows it for every
 * address no route serves and wherever notFound() is called; the status stays a real 404 (the
 * order confirmation's proxy rewrites an unknown reference to an unserved path, which lands here).
 * Laid out like the order confirmation: title, a sentence, one pill.
 */
export default function NotFound() {
  return (
    <section className="flex flex-col items-center px-4 pb-16 max-md:pt-6!" style={{ paddingTop: measurementLayout.titleTop }}>
      <SectionHeading as="h1">{C.title}</SectionHeading>
      <p
        className={`max-w-[657px] pl-[0.194em] text-center text-body text-ink ${phoneBody}`}
        style={{ marginTop: orderConfirmation.layout.messageTop }}
      >
        {C.message}
      </p>
      <div className="max-md:mt-8! max-md:w-full" style={{ marginTop: orderConfirmation.layout.buttonTop }}>
        <PillLink href={C.homeHref}>{C.homeLabel}</PillLink>
      </div>
    </section>
  );
}
