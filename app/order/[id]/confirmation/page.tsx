import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OrderConfirmation from "@/src/components/site/OrderConfirmation";
import { getOrderReference } from "@/src/server/orders";

export const metadata: Metadata = {
  title: "Order request received | 2Stitchs",
  // A confirmation is for the customer who has the link, not for search engines.
  robots: { index: false, follow: false },
};

// The page looks the order up before it renders anything, so an unknown reference ends in a real
// HTTP 404 (notFound() only sets the status before streaming starts). That means this route blocks
// on its server lookup instead of streaming a placeholder first, which Cache Components only allows
// when the route opts out here. Nothing links to it for a navigation that needs to feel instant.
export const instant = false;

/**
 * Order confirmation. The customer can refresh it or reopen its URL and still see their order
 * reference. The reference is looked up on the server, and only the reference reaches the page:
 * not the order, and nothing about the customer. A reference that isn't a stored order is a 404.
 */
export default async function OrderConfirmationPage({ params }: PageProps<"/order/[id]/confirmation">) {
  const { id } = await params;
  const reference = await getOrderReference(id);
  if (reference === null) notFound();
  return <OrderConfirmation reference={reference} />;
}
