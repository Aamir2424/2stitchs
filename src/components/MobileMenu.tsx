"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

type NavItem = { label: string; href: string };
type Icon = { src: string; width: number; height: number };

type Props = {
  nav: readonly NavItem[];
  cta: NavItem;
  badge: string;
  cart: Icon;
  account: Icon;
  /** The logo link, rendered by the server component. */
  logo: ReactNode;
};

/**
 * The header below 768px: the logo and a menu button. The menu holds the same links as the desktop
 * header. Escape closes it and returns focus to the button; following a link closes it.
 */
export default function MobileMenu({ nav, cta, badge, cart, account, logo }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  // A link to the current page doesn't navigate, so close on any link click as well.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);
  const linkClass =
    "flex min-h-12 items-center pl-[0.2em] text-[14px] leading-[1.4] font-bold tracking-[0.2em] text-paper uppercase " +
    "outline-offset-2 focus-visible:outline-2 focus-visible:outline-paper";

  return (
    <div className="flex h-full items-center justify-between px-4 md:hidden">
      {logo}
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Menu"
        onClick={() => setOpen((o) => !o)}
        className="-mr-2 flex size-12 items-center justify-center rounded-badge text-paper outline-offset-2 focus-visible:outline-2 focus-visible:outline-paper"
      >
        <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {open ? (
            <path d="M6 6l12 12M18 6L6 18" />
          ) : (
            <path d="M4 7h16M4 12h16M4 17h16" />
          )}
        </svg>
      </button>

      <nav
        id={panelId}
        aria-label="Main"
        className={
          "absolute inset-x-0 top-full z-30 bg-burgundy px-4 pt-2 pb-6 " +
          "transition-[opacity,translate,visibility] duration-150 ease-out motion-reduce:transition-none " +
          (open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-1 opacity-0")
        }
      >
        <ul>
          {nav.map((item) => (
            <li key={item.href} className="border-b border-paper/15">
              <Link href={item.href} onClick={close} className={linkClass}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href={cta.href}
          onClick={close}
          className={
            "mt-6 flex min-h-12 w-full items-center justify-center rounded-control bg-paper pl-[0.2em] text-[14px] font-bold " +
            "tracking-[0.2em] text-burgundy uppercase outline-offset-4 focus-visible:outline-2 focus-visible:outline-paper"
          }
        >
          {cta.label}
        </Link>
        {/* Display only, as on desktop: the region badge, cart and account icons. */}
        <div className="mt-6 flex items-center justify-center gap-4">
          <span className="flex h-6 min-w-10 items-center justify-center rounded-badge bg-paper px-1.5 pl-[calc(0.375rem+0.2em)] text-[12px] font-bold tracking-[0.2em] text-burgundy">
            {badge}
          </span>
          <Image src={cart.src} alt="" aria-hidden width={cart.width} height={cart.height} unoptimized className="size-6" />
          <Image src={account.src} alt="" aria-hidden width={account.width} height={account.height} unoptimized className="size-6" />
        </div>
      </nav>
    </div>
  );
}
