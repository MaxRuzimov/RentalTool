import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cancelBookingCore } from "@/lib/bookings/cancelBookingCore";

// Stripe SDK (via cancelBookingCore -> payments/stripe.ts) needs Node, not
// Edge — same reasoning as the webhook and cron routes.
export const runtime = "nodejs";

/**
 * Audit fixes batch 1, item 8 (docs/design/audit-fixes-batch1-spec.md):
 * mobile has no safe way to issue a Stripe refund or write to `payments`
 * directly (both require secrets that only exist on the Next.js web
 * server), so mobile's `cancelBooking` now calls this Route Handler over
 * HTTP instead of writing to the DB itself. Authenticated by a Supabase
 * bearer access token (`Authorization: Bearer <token>`) — the same token
 * mobile's own Supabase client already holds from `supabase.auth.getSession()`
 * — verified here via `supabase.auth.getUser(token)` against a plain
 * anon-key client (no precedent elsewhere in this codebase for verifying a
 * *user* bearer token server-side, unlike the webhook/cron routes which are
 * authenticated by a static secret instead of a user identity; this is the
 * most direct mechanism Supabase supports for exactly this purpose).
 *
 * Delegates all actual cancellation logic to `cancelBookingCore`, the same
 * shared function the web Server Action `cancelBooking` calls — identical
 * refund/payout-safeguard behavior through both entry points.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id: bookingId } = await params;

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : null;

  if (!token) {
    return Response.json({ status: "error", message: "Missing bearer token." }, { status: 401 });
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error("POST /api/bookings/[id]/cancel: Supabase env vars are not set");
    return Response.json({ status: "error", message: "Could not cancel this booking. Please try again." }, { status: 500 });
  }

  // A plain (non-SSR, no cookies) anon-key client whose only job is
  // verifying the bearer token belongs to a real, current Supabase user —
  // it never touches any table itself.
  const authClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(token);

  if (authError || !user) {
    return Response.json({ status: "error", message: "Your session has expired. Please log in again." }, { status: 401 });
  }

  try {
    const result = await cancelBookingCore(bookingId, user.id);
    const httpStatus = result.status === "error" ? 400 : 200;
    return Response.json(result, { status: httpStatus });
  } catch (err) {
    console.error("POST /api/bookings/[id]/cancel: unexpected error", err);
    return Response.json(
      { status: "error", message: "Could not cancel this booking. Please try again." },
      { status: 500 },
    );
  }
}
