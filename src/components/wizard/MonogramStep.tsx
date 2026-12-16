"use client";

import { useId } from "react";
import { formatPriceDelta, monogramStep, monogramStyles } from "@/src/config/steps.config";
import { monogramFontVariables } from "@/src/fonts/monogram";
import { DeckPhoto, StepNav, StepTitle, trackLabel, trackWide } from "./StepChrome";
import { phoneLabel, phoneStepTop } from "./tracking";

type Props = {
  text: string;
  style: string | undefined;
  onTextChange: (text: string) => void;
  onSelectStyle: (styleId: string) => void;
  onNext: () => void;
  onBack: () => void;
  canGoNext: boolean;
  canGoBack: boolean;
  /** Move keyboard focus to the title when the step appears (not on first page load). */
  focusTitle?: boolean;
};

/**
 * Screen 24: the jacket-lining photo, the monogram input and the four style choices.
 * The photo already shows a sample name ("AAMIR") on the lining; the customer's own text
 * appears only in the input beside it, never over the photo.
 * Below 768px the row stacks: title and input first, then the styles two by two, then the photo.
 */
export default function MonogramStep({ text, style, onTextChange, onSelectStyle, onNext, onBack, canGoNext, canGoBack, focusTitle }: Props) {
  const titleId = useId();
  const hintId = useId();
  const priceId = useId();
  const stylesLabelId = useId();
  const groupName = useId();
  const L = monogramStep.layout;

  return (
    // monogramFontVariables declares the font variables the "ABC" samples use (font-monogram-*).
    <section className={`${monogramFontVariables} flex flex-col items-center px-4 pb-10 ${phoneStepTop}`}>
      <div
        className="flex flex-wrap items-start justify-center max-md:w-full max-md:flex-col max-md:items-stretch max-md:gap-8! max-md:pr-0!"
        // The deck's row starts 42.2px from the left and ends 81px from the right; padding the
        // right side by the difference puts the centred row at those positions.
        style={{ paddingRight: L.stylesRight - L.photoLeft, rowGap: 32 }}
      >
        <div
          className="relative shrink-0 overflow-hidden max-md:order-3 max-md:m-0! max-md:w-full!"
          style={{ width: L.photoWidth, maxWidth: "100%", aspectRatio: `${L.photoWidth} / ${L.photoHeight}`, marginTop: L.photoTop, marginRight: L.photoGap }}
        >
          <DeckPhoto image={monogramStep.image} width={L.photoWidth} />
        </div>

        <div className="flex flex-col items-center max-md:order-1 max-md:m-0! max-md:w-full!" style={{ width: L.columnWidth, maxWidth: "100%", marginTop: L.titleTop }}>
          <StepTitle id={titleId} autoFocus={focusTitle}>
            {monogramStep.title}
          </StepTitle>
          <p id={hintId} className={`${trackLabel} text-center text-option text-ink ${phoneLabel} max-md:mt-4!`} style={{ marginTop: L.hintTop }}>
            {monogramStep.hint}
          </p>
          <input
            type="text"
            value={text}
            // The reducer keeps only capital letters A-Z, at most 10 (sanitizeMonogramText).
            onChange={(e) => onTextChange(e.target.value)}
            aria-labelledby={titleId}
            aria-describedby={`${hintId} ${priceId}`}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={
              `${trackWide} block w-full rounded-full bg-burgundy text-center text-input-display text-paper caret-paper ` +
              "outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4 " +
              // Phones: less tracking, so ten letters fit a 360px screen.
              "max-md:mt-2! max-md:pl-[0.3em] max-md:tracking-[0.3em]"
            }
            style={{ height: L.inputHeight, marginTop: L.inputTop }}
          />
          <p id={priceId} className={`${trackLabel} text-center text-option text-ink ${phoneLabel} max-md:mt-2!`} style={{ marginTop: L.priceTop }}>
            {formatPriceDelta(monogramStep.priceDelta)}
          </p>
        </div>

        <div className="shrink-0 max-md:order-2 max-md:m-0!" style={{ marginTop: L.stylesTop, marginLeft: L.stylesGap }}>
          <span id={stylesLabelId} className="sr-only">
            MONOGRAM STYLE
          </span>
          <div
            role="radiogroup"
            aria-labelledby={stylesLabelId}
            className="flex flex-col max-md:grid max-md:grid-cols-2 max-md:gap-x-3! max-md:gap-y-2!"
            style={{ gap: L.rowGap }}
          >
            {monogramStyles.map((s, i) => {
              const checked = style === s.id;
              return (
                <label key={s.id} className="flex cursor-pointer items-center max-md:min-h-12 max-md:justify-center max-md:gap-4!" style={{ gap: L.sampleGap }}>
                  <input
                    type="radio"
                    name={groupName}
                    value={s.id}
                    checked={checked}
                    // Without a selection, the first style is the one Tab lands on.
                    tabIndex={(style === undefined ? i === 0 : checked) ? 0 : -1}
                    onChange={() => onSelectStyle(s.id)}
                    aria-label={`${s.label} STYLE`}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden
                    className={
                      // As in the reference: a white rounded square with a 1.5px burgundy outline.
                      // Inset shadow, not border: Chrome rounds a 1.5px border down to 1px.
                      "flex shrink-0 items-center justify-center rounded-checkbox bg-paper text-burgundy " +
                      "shadow-[inset_0_0_0_1.5px_var(--color-burgundy)] " +
                      // Selected (not in the reference, which shows none): a 3px border, the design's
                      // stroke weight for a selection (screen 25), and a tick.
                      "peer-checked:shadow-[inset_0_0_0_3px_var(--color-burgundy)] peer-checked:*:opacity-100 " +
                      "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ink"
                    }
                    style={{ width: L.boxSize, height: L.boxSize }}
                  >
                    <svg viewBox="0 0 24 24" className="size-[62%] opacity-0" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                  <span aria-hidden className={`${s.sampleClass} text-monogram-sample text-ink peer-checked:text-burgundy`}>
                    {monogramStep.sample}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      <StepNav onBack={onBack} onNext={onNext} canGoBack={canGoBack} canGoNext={canGoNext} />
    </section>
  );
}
