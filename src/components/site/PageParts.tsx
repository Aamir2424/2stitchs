import Link from "next/link";
import { phoneHeading, phonePill, trackWide } from "@/src/components/wizard/tracking";

// Shared pieces of the public pages. Styles follow DESIGN.md (type scale, standard pill); below
// 768px, the phone sizes in tracking.ts.

type HeadingProps = { children: string; as?: "h1" | "h2"; className?: string };

/** Section heading (text-heading, maroon), positioned like the wizard titles: the deck sets the
 * text 10.5px lower inside its 47px box, so the translate keeps everything below in place. */
export function SectionHeading({ children, as: Tag = "h2", className = "" }: HeadingProps) {
  return (
    <Tag className={`${trackWide} translate-y-[10.5px] text-center text-heading text-maroon uppercase ${phoneHeading} ${className}`}>
      {children}
    </Tag>
  );
}

/**
 * The design's standard 287 x 42 burgundy pill (DESIGN.md, Controls) as a link. `fullReload` makes
 * it a plain link, so the browser loads the target as a new page and no client-side state survives
 * (START A NEW DESIGN uses it to open a fresh wizard).
 */
export function PillLink({
  href,
  children,
  className = "",
  fullReload = false,
}: {
  href: string;
  children: string;
  className?: string;
  fullReload?: boolean;
}) {
  const classes =
    `${trackWide} flex h-control w-cta max-w-full items-center justify-center rounded-control bg-burgundy ` +
    `text-button text-paper uppercase transition-opacity hover:opacity-90 ` +
    `focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink ${phonePill} ${className}`;
  if (fullReload) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes}>
      {children}
    </Link>
  );
}
