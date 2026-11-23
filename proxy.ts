import { NextResponse, type NextRequest } from "next/server";
import { getOrderReference } from "@/src/server/orders";

// The HTTP status of a page is fixed before its body streams, and Cache Components serves the
// route's shell first, so notFound() inside the confirmation page can only produce a 200 with a
// not-found body. This proxy checks the reference before the page runs and answers an unknown one
// with a real 404 (a rewrite to a path that doesn't exist). It uses the same narrow lookup as the
// page, which returns only the reference, so it is the one place to keep in step when the order
// store changes (Task 10).
export async function proxy(request: NextRequest) {
  const id = request.nextUrl.pathname.split("/")[2] ?? "";
  let reference: string | null = null;
  try {
    reference = await getOrderReference(decodeURIComponent(id));
  } catch {
    reference = null;
  }
  if (reference !== null) return NextResponse.next();
  return NextResponse.rewrite(new URL("/order-not-found", request.url));
}

export const config = {
  matcher: "/order/:id/confirmation",
};
