// Where an order's confirmation lives. A plain function with no React and no server-only code,
// so the summary (browser) and the confirmation route (server) build and read the same URL.

/** The confirmation page of a stored order, e.g. /order/<id>/confirmation. */
export function orderConfirmationPath(orderId: string): string {
  return `/order/${encodeURIComponent(orderId)}/confirmation`;
}
