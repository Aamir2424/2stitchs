// Wide-tracked text carries its letter-spacing after the last glyph; this left padding
// re-centres it, as in the design (DESIGN.md, type scale).
// A plain module (not "use client"), so Server Components can use the values too.
export const trackWide = "pl-[0.463em]";
export const trackLabel = "pl-[0.194em]";

// Phone layout (below 768px, Tailwind's max-md). The design is drawn at 1440px only; on phones
// the same styles are set at sizes a phone can read and tap (DESIGN.md, "Phones"). Every value is
// behind max-md:, so 768px and wider render exactly as before. Where a component sets a size in
// an inline style, the phone class carries "!" so it wins.

/** Page and step titles: 22px, 0.2em tracking, no deck offset. */
export const phoneHeading = "max-md:translate-y-0 max-md:pl-[0.2em] max-md:text-[22px] max-md:leading-[1.3] max-md:tracking-[0.2em]";
/** Subheadings (measurement names, summary blocks): 20px, 0.2em tracking. */
export const phoneSubheading = "max-md:pl-[0.2em] max-md:text-[20px] max-md:leading-[1.3] max-md:tracking-[0.2em]";
/** Pill buttons and links: full width, 48px high, 14px text. */
export const phonePill = "max-md:h-12! max-md:w-full! max-md:pl-[0.2em] max-md:text-[14px] max-md:tracking-[0.2em]";
/** Running text: 16px. */
export const phoneBody = "max-md:pl-0 max-md:text-[16px] max-md:leading-[1.6] max-md:tracking-[0.04em]";
/** Captions, field labels, prices and other small text: 12px. */
export const phoneLabel = "max-md:pl-[0.15em] max-md:text-[12px] max-md:leading-[1.4] max-md:tracking-[0.15em]";
/** Text typed into a field: 16px (smaller text makes iOS zoom the page on focus). */
export const phoneInput = "max-md:text-[16px] max-md:tracking-[0.15em]";
/** A step's top spacing on phones, replacing the deck's measured offset. */
export const phoneStepTop = "max-md:mt-0! max-md:pt-6!";
