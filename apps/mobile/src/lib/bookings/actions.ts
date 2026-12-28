/**
 * Booking mutations (create/cancel/approve/decline) — a direct port of
 * `apps/web/src/app/bookings/actions.ts`'s logic and exact copy (spec §11),
 * adapted to run on-device against the RN Supabase client instead of inside
 * a Next.js server action. RLS + the `bookings_enforce_transition` trigger
 * remain the real enforcement boundary (same as they already are for any
 * other API caller, including a hand-built request) — the pre-checks below
 * exist purely to surface the same friendly, specific copy web shows,
 * mirroring web's defense-in-depth checks rather than re-deriving new
 * validation logic.
 *
 * Audit fixes batch 1 (docs/design/audit-fixes-batch1-spec.md):
 * - item 2: catch the new DB-level exclusion-constraint violation
 *   (23P01) in `approveBooking`'s final UPDATE.
 * - item 3: lock the listing's current price onto the booking at
 *   request-creation time in `createBookingRequest`.
 * - item 6: reject approving a request whose dates have already passed.
 * - item 7: port web's Stripe payout-readiness gate to `approveBooking`.
 * - item 8: `cancelBooking` no longer writes to the DB directly — it calls
 *   the web app's `/api/bookings/[id]/cancel` Route Handler with a bearer
 *   token, since issuing a Stripe refund needs secrets that only exist on
 *   the web server (see apps/web/src/lib/bookings/cancelBookingCore.ts).
 * - item 14: every exported function is wrapped in try/catch, so an
 *   unexpected network/timeout failure returns a friendly error instead of
 *   throwing with no UI feedback.
 */
import { supabase, API_BASE_URL } from "@/lib/supabase/client";
import { todayISODate } from "@/lib/bookings/pricing";

export type BookingActionState = { status: "success" } | { status: "error"; message: string };

const COPY = {
  sessionExpired: "Your session has expired. Please log in again.",
  ownListing: "You can't request to rent your own listing.",
  noStartDate: "Please choose a start date.",
  pastStartDate: "Start date can't be in the past.",
  endBeforeStart: "End date must be on or after the start date.",
  conflictAtRequest:
    "Those dates aren't available — this tool is already booked then. Please choose different dates.",
  conflictAtApproval:
    "Couldn't approve — these dates were just booked by another approved request. Decline this request or ask the renter to choose different dates.",
  noPermission: "You do not have permission to manage this booking.",
  // spec docs/design/payments-spec-phase2.md §5 — exact same copy as web.
  payoutsNotReady: "Set up payouts before approving requests — visit your profile to connect Stripe.",
  // Audit fixes batch 1, item 6 — exact same copy as web.
  requestExpired:
    "This request's dates have already passed — please decline it instead of approving it.",
  // Audit fixes batch 1, item 8 — generic fallback if the cancel route is
  // unreachable or returns something unparseable.
  cancelFailed: "Could not cancel this booking. Please try again.",
};

function parseDates(
  startDate: string,
  endDate: string,
): { start_date: string; end_date: string } | { error: string } {
  const start_date = startDate.trim();
  const end_date = endDate.trim();

  if (!start_date) {
    return { error: COPY.noStartDate };
  }
  if (start_date < todayISODate()) {
    return { error: COPY.pastStartDate };
  }
  if (!end_date || end_date < start_date) {
    return { error: COPY.endBeforeStart };
  }
  return { start_date, end_date };
}

export async function createBookingRequest(
  listingId: string,
  startDate: string,
  endDate: string,
): Promise<BookingActionState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("id, owner_id, price_amount, price_unit")
      .eq("id", listingId)
      .maybeSingle();

    if (!listing) {
      return { status: "error", message: "This listing is no longer available." };
    }

    if (listing.owner_id === user.id) {
      return { status: "error", message: COPY.ownListing };
    }

    const parsed = parseDates(startDate, endDate);
    if ("error" in parsed) {
      return { status: "error", message: parsed.error };
    }

    const { data: hasConflict, error: overlapError } = await supabase.rpc(
      "booking_has_approved_overlap",
      {
        p_listing_id: listingId,
        p_start_date: parsed.start_date,
        p_end_date: parsed.end_date,
      },
    );

    if (overlapError) {
      console.error(overlapError);
      return { status: "error", message: "Could not check availability. Please try again." };
    }

    if (hasConflict) {
      return { status: "error", message: COPY.conflictAtRequest };
    }

    const { error } = await supabase.from("bookings").insert({
      listing_id: listingId,
      renter_id: user.id,
      start_date: parsed.start_date,
      end_date: parsed.end_date,
      status: "pending",
      // Audit fixes batch 1, item 3: lock the listing's current price onto
      // this booking at request-creation time, so an owner editing the
      // listing's price after approving this request can never change what
      // the renter is actually charged at checkout (web's checkout.ts reads
      // these columns first, falling back to the live listing price only
      // for pre-migration bookings that have neither). Mobile has no
      // checkout flow of its own — this is purely so web's checkout reads
      // the right value for a booking created from mobile.
      locked_price_amount: listing.price_amount,
      locked_price_unit: listing.price_unit,
    });

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not send your request. Please try again." };
    }

    return { status: "success" };
  } catch (err) {
    console.error("createBookingRequest: unexpected error", err);
    return { status: "error", message: "Could not send your request. Please try again." };
  }
}

/**
 * Audit fixes batch 1, item 8: delegates to the web app's
 * `/api/bookings/[id]/cancel` Route Handler (backed by the shared
 * `cancelBookingCore`, apps/web/src/lib/bookings/cancelBookingCore.ts) —
 * mobile has no safe way to hold the Stripe secret key or the service-role
 * Supabase client, both of which issuing a real refund requires. The route
 * returns the same `{ status, message? }` shape this function already
 * returns, so its JSON body is passed straight through.
 */
export async function cancelBooking(bookingId: string): Promise<BookingActionState> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const token = session?.access_token;
    if (!token) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const response = await fetch(`${API_BASE_URL}/api/bookings/${bookingId}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    const body = (await response.json().catch(() => null)) as BookingActionState | null;
    if (!body || (body.status !== "success" && body.status !== "error")) {
      return { status: "error", message: COPY.cancelFailed };
    }
    return body;
  } catch (err) {
    console.error("cancelBooking: unexpected error", err);
    return { status: "error", message: COPY.cancelFailed };
  }
}

export async function approveBooking(bookingId: string): Promise<BookingActionState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, listing_id, start_date, end_date")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("owner_id, price_unit")
      .eq("id", booking.listing_id)
      .maybeSingle();

    if (!listing || listing.owner_id !== user.id) {
      return { status: "error", message: COPY.noPermission };
    }

    // Audit fixes batch 1, item 7 — port web's owner payout-readiness gate
    // (payments-spec-phase2.md §5): an owner who hasn't completed Stripe
    // Connect onboarding can't ever be paid out once this request heads into
    // a paid checkout, so a non-hourly listing's request can't be approved
    // until `stripe_accounts.payouts_enabled` is true. Hourly listings have
    // no checkout flow this phase, so they're exempt.
    if (listing.price_unit !== "hour") {
      const { data: stripeAccount } = await supabase
        .from("stripe_accounts")
        .select("payouts_enabled")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!stripeAccount?.payouts_enabled) {
        return { status: "error", message: COPY.payoutsNotReady };
      }
    }

    if (booking.status !== "pending") {
      return { status: "error", message: "This request can no longer be approved." };
    }

    // Audit fixes batch 1, item 6: nothing previously stopped an owner from
    // approving a `pending` request whose `end_date` is already in the past.
    if (booking.end_date < todayISODate()) {
      return { status: "error", message: COPY.requestExpired };
    }

    const { data: hasConflict, error: overlapError } = await supabase.rpc(
      "booking_has_approved_overlap",
      {
        p_listing_id: booking.listing_id,
        p_start_date: booking.start_date,
        p_end_date: booking.end_date,
        p_exclude_booking_id: booking.id,
      },
    );

    if (overlapError) {
      console.error(overlapError);
      return { status: "error", message: "Could not check availability. Please try again." };
    }

    if (hasConflict) {
      return { status: "error", message: COPY.conflictAtApproval };
    }

    const { error } = await supabase.from("bookings").update({ status: "approved" }).eq("id", bookingId);

    if (error) {
      // Audit fixes batch 1, item 2: the application-level checkpoint-2
      // re-check above is a genuine read-then-write race — the new
      // bookings_no_overlapping_approved exclusion constraint
      // (00000000000018_bookings_no_overlap_constraint.sql) is the real,
      // DB-level backstop. Postgres reports a race lost against it as error
      // code 23P01 (exclusion_violation) — surface the same friendly
      // conflict copy instead of a raw DB error in that specific case.
      if (error.code === "23P01") {
        return { status: "error", message: COPY.conflictAtApproval };
      }
      console.error(error);
      return { status: "error", message: "Could not approve this request. Please try again." };
    }

    return { status: "success" };
  } catch (err) {
    console.error("approveBooking: unexpected error", err);
    return { status: "error", message: "Could not approve this request. Please try again." };
  }
}

export async function declineBooking(bookingId: string): Promise<BookingActionState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, status, listing_id")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return { status: "error", message: COPY.noPermission };
    }

    const { data: listing } = await supabase
      .from("listings")
      .select("owner_id")
      .eq("id", booking.listing_id)
      .maybeSingle();

    if (!listing || listing.owner_id !== user.id) {
      return { status: "error", message: COPY.noPermission };
    }

    if (booking.status !== "pending") {
      return { status: "error", message: "This request can no longer be declined." };
    }

    const { error } = await supabase.from("bookings").update({ status: "declined" }).eq("id", bookingId);

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not decline this request. Please try again." };
    }

    return { status: "success" };
  } catch (err) {
    console.error("declineBooking: unexpected error", err);
    return { status: "error", message: "Could not decline this request. Please try again." };
  }
}
