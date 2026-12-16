// Layout checks for a phone-sized window, run inside the page. Each returns a list of problems
// (empty when the screen is fine), so a test can check three widths and report everything at once.
//
// What counts as a problem:
//   - the page scrolls sideways, or anything visible sits outside the window;
//   - text is cut off: part of it is outside the window or outside a box that clips it;
//   - text smaller than 12px;
//   - a control (link, button, field, video, option tile) that is outside the window, hidden under
//     something else, or overlapping another control;
//   - a button or field under 48px high, or a pill button that isn't full width (16px margins);
//   - text typed into a field under 16px (iOS zooms the page on focus);
//   - a page title outside 20-24px, or (on the site's own titles) tracking far from 0.2em.
// Hidden things are ignored: display:none, visibility:hidden, inert and .sr-only.

import type { Page } from "playwright";

export type PhoneCheckOptions = {
  /** Only check controls inside this selector (e.g. "header" while the menu is open over the page). */
  controlsIn?: string;
  /**
   * The phone's screen width. Mobile WebKit widens its layout viewport to fit content that is too
   * wide (and zooms out), so the page's own width can't be trusted: everything is measured
   * against this. Default: the document's client width.
   */
  screenWidth?: number;
  /**
   * The phone size rules (12px text, 16px field text, 48px buttons, full-width pills, 20-24px
   * titles). Default true; false for tablets, which keep the desktop sizes and are only checked
   * for fit (sideways scrolling, cut-off text, hidden or overlapping controls).
   */
  sizeRules?: boolean;
};

export async function phoneProblems(page: Page, options: PhoneCheckOptions = {}): Promise<string[]> {
  // tsx (esbuild keepNames) wraps the named functions below in __name(), which the page lacks.
  await page.evaluate("globalThis.__name ??= (fn) => fn");
  return page.evaluate(({ controlsIn, screenWidth, sizeRules = true }) => {
    const problems: string[] = [];
    const vw = screenWidth ?? document.documentElement.clientWidth;
    const TOL = 1;

    const name = (el: Element) => {
      const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 36);
      const cls = String(el.getAttribute("class") ?? "").split(" ").slice(0, 3).join(".");
      return `<${el.tagName.toLowerCase()}${cls ? "." + cls : ""}>${text ? ` "${text}"` : ""}`;
    };
    const ignored = (el: Element) => !!el.closest(".sr-only, [inert], script, style, noscript, template");
    const shown = (el: Element) => !ignored(el) && getComputedStyle(el).visibility === "visible" && el.getClientRects().length > 0;

    type Box = { left: number; top: number; right: number; bottom: number };
    /** The part of a box left after every clipping ancestor (overflow other than visible) cuts it. */
    const clipped = (el: Element, box: Box = el.getBoundingClientRect(), includeSelf = false): Box => {
      let { left, top, right, bottom } = box;
      for (let a: Element | null = includeSelf ? el : el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const r = a.getBoundingClientRect();
        if (cs.overflowX !== "visible") {
          left = Math.max(left, r.left);
          right = Math.min(right, r.right);
        }
        if (cs.overflowY !== "visible") {
          top = Math.max(top, r.top);
          bottom = Math.min(bottom, r.bottom);
        }
      }
      return { left, top, right, bottom };
    };
    const hasArea = (b: Box) => b.right - b.left > 0.5 && b.bottom - b.top > 0.5;
    const outsideWindow = (b: Box) => b.left < -TOL || b.right > vw + TOL;
    const limit = (list: string[], n = 6) => (list.length > n ? [...list.slice(0, n), `…and ${list.length - n} more`] : list);

    // 1. Sideways scrolling, and anything visible outside the window.
    const scrollWidth = document.documentElement.scrollWidth;
    if (scrollWidth > vw) problems.push(`scrolls sideways: page is ${scrollWidth}px wide in a ${vw}px window`);
    const outside: string[] = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (!shown(el)) continue;
      const b = clipped(el);
      if (hasArea(b) && outsideWindow(b)) outside.push(`${name(el)} spans ${Math.round(b.left)}..${Math.round(b.right)}`);
    }
    if (outside.length) problems.push(`outside the window: ${limit(outside, 4).join("; ")}`);

    // 2. Text: cut off, or smaller than 12px.
    const cut: string[] = [];
    const small: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const parent = node.parentElement;
      if (!parent || !shown(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      if (rects.length === 0) continue;
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size < 11.95) small.push(`${name(parent)} at ${size.toFixed(1)}px`);
      for (const r of rects) {
        const c = clipped(parent, r, true);
        const lost = c.left > r.left + TOL || c.right < r.right - TOL || c.top > r.top + TOL || c.bottom < r.bottom - TOL;
        if (lost || outsideWindow(r)) {
          cut.push(`${name(parent)} (text ${Math.round(r.left)}..${Math.round(r.right)}, visible ${Math.round(c.left)}..${Math.round(c.right)})`);
          break;
        }
      }
    }
    if (cut.length) problems.push(`text cut off: ${limit(cut).join("; ")}`);
    if (small.length && sizeRules) problems.push(`text under 12px: ${limit(small).join("; ")}`);

    // 3. Controls: inside the window, not covered, not overlapping one another.
    const controls = [
      ...document.body.querySelectorAll("a[href], button, input:not([type=hidden]), textarea, select, video[controls], label"),
    ].filter((el) => {
      if (el.tagName === "LABEL" && !el.querySelector(":scope > input.sr-only")) return false;
      if (controlsIn && !el.closest(controlsIn)) return false;
      return shown(el) && hasArea(clipped(el));
    });
    const pageBox = (el: Element) => {
      const b = clipped(el);
      return { left: b.left + scrollX, right: b.right + scrollX, top: b.top + scrollY, bottom: b.bottom + scrollY };
    };
    const boxes = controls.map(pageBox);
    const overlaps: string[] = [];
    for (let i = 0; i < controls.length; i++) {
      for (let j = i + 1; j < controls.length; j++) {
        const [a, b] = [controls[i], controls[j]];
        if (a.contains(b) || b.contains(a)) continue;
        const w = Math.min(boxes[i].right, boxes[j].right) - Math.max(boxes[i].left, boxes[j].left);
        const h = Math.min(boxes[i].bottom, boxes[j].bottom) - Math.max(boxes[i].top, boxes[j].top);
        if (w > TOL && h > TOL) overlaps.push(`${name(a)} and ${name(b)}`);
      }
    }
    if (overlaps.length) problems.push(`controls overlap: ${limit(overlaps).join("; ")}`);

    const covered: string[] = [];
    const offscreen: string[] = [];
    const startX = scrollX;
    const startY = scrollY;
    for (const el of controls) {
      el.scrollIntoView({ block: "center", inline: "nearest" });
      const b = clipped(el);
      if (outsideWindow(b)) offscreen.push(name(el));
      const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      if (!hit || !(hit === el || el.contains(hit))) covered.push(`${name(el)} under ${hit ? name(hit) : "nothing"}`);
    }
    scrollTo(startX, startY);
    if (offscreen.length) problems.push(`controls outside the window: ${limit(offscreen).join("; ")}`);
    if (covered.length) problems.push(`controls hidden under something: ${limit(covered).join("; ")}`);

    // 4. Size rules for buttons, fields and titles.
    if (!sizeRules) return problems;
    const contentWidth = vw - 32;
    const short: string[] = [];
    const narrow: string[] = [];
    const smallInput: string[] = [];
    for (const el of controls) {
      const r = el.getBoundingClientRect();
      const isField = el.matches("input:not([type=radio]):not([type=checkbox]), textarea, select");
      if (el.matches("button, select") || isField || el.matches('a[class*="rounded-control"]')) {
        if (r.height < 47.5 && !el.matches("textarea")) short.push(`${name(el)} ${r.height.toFixed(1)}px high`);
      }
      if (el.matches('button[class*="rounded-control"], a[class*="rounded-control"]') && !el.closest("header")) {
        if (r.width < contentWidth - TOL) narrow.push(`${name(el)} ${Math.round(r.width)}px of ${contentWidth}px`);
      }
      if (isField) {
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < 15.95) smallInput.push(`${name(el)} at ${size.toFixed(1)}px`);
      }
    }
    if (short.length) problems.push(`buttons or fields under 48px high: ${limit(short).join("; ")}`);
    if (narrow.length) problems.push(`pill buttons not full width: ${limit(narrow).join("; ")}`);
    if (smallInput.length) problems.push(`field text under 16px: ${limit(smallInput).join("; ")}`);

    for (const h1 of document.querySelectorAll("main h1")) {
      if (!shown(h1)) continue;
      const cs = getComputedStyle(h1);
      const size = parseFloat(cs.fontSize);
      if (size < 19.95 || size > 24.05) problems.push(`title ${name(h1)} is ${size.toFixed(1)}px (want 20-24)`);
      // Next's built-in 404 title keeps its own style.
      if (!h1.classList.contains("next-error-h1")) {
        const tracking = parseFloat(cs.letterSpacing) / size;
        if (!(tracking > 0.15 && tracking < 0.25)) problems.push(`title ${name(h1)} tracking is ${tracking.toFixed(2)}em (want about 0.2em)`);
      }
    }
    return problems;
  }, options);
}

/** Runs phoneProblems at each width (keeping the window height), labelled by width. */
export async function problemsAtWidths(page: Page, widths: readonly number[], options: PhoneCheckOptions = {}): Promise<string[]> {
  const height = page.viewportSize()?.height ?? 844;
  const all: string[] = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height });
    // Let layout and any short transition settle after the resize.
    await page.waitForTimeout(120);
    for (const problem of await phoneProblems(page, { ...options, screenWidth: width })) all.push(`${width}px: ${problem}`);
  }
  return all;
}
