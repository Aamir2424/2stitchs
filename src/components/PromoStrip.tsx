import { freeShippingMessage } from "@/src/config/site";

// Grey promo strip under the header: 30px, black at 67% (renders #545454 on white).
// It is translucent by design: on the home page the hero photo runs underneath it
// (screen 02), so it sits above page content (z-10). Below 768px the text is 12px with
// narrower tracking so the message fits on one line at 360px.
export default function PromoStrip() {
  return (
    <div className="relative z-10 flex h-strip w-full items-center justify-center bg-strip max-md:h-auto max-md:min-h-8 max-md:px-4 max-md:py-1.5">
      {/* pl offsets the trailing letter-spacing so the text is optically centred. */}
      <p className="pl-[0.463em] text-banner text-strip-text uppercase max-md:pl-[0.1em] max-md:text-center max-md:text-[12px] max-md:leading-[1.4] max-md:tracking-[0.1em]">{freeShippingMessage()}</p>
    </div>
  );
}
