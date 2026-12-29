/**
 * Account-deletion spec (docs/design/account-deletion-spec.md, "Refactor:
 * extract deleteListingCore") — the "guard + delete + storage cleanup" half
 * of what was previously all inline in `deleteListing`
 * (apps/web/src/app/listings/actions.ts), minus the session/ownership check
 * (the caller already knows which listing ids belong to the user, since it
 * queried `owner_id = userId` itself). Same extraction precedent as
 * `cancelBookingCore.ts` and `payout.ts`'s `releasePayoutForBooking`.
 *
 * Used by two callers:
 *   - `deleteListing` (apps/web/src/app/listings/actions.ts), now a thin
 *     wrapper: verify session, verify ownership, call this, `redirect(...)`.
 *     Existing behavior/error messages for that path are unchanged.
 *   - `deleteAccountCore` (apps/web/src/lib/account/deleteAccountCore.ts),
 *     which calls this once per listing owned by the account being deleted,
 *     after its own account-wide guard has already confirmed none of them
 *     have a blocking booking.
 *
 * Uses the service-role client (not the caller's session client) since the
 * account-deletion caller has no session/cookies to work with — same
 * reasoning as `cancelBookingCore`.
 */
import { createServiceClient } from "@/lib/supabase/service";

export type DeleteListingCoreResult = {
  status: "success" | "error";
  message?: string;
};

const BLOCKING_BOOKING_STATUSES = new Set(["pending", "approved"]);
const BLOCKING_PAYMENT_STATUSES = new Set([
  "pending",
  "succeeded",
  "transferred",
  "partially_refunded",
]);

export async function deleteListingCore(listingId: string): Promise<DeleteListingCoreResult> {
  const supabase = createServiceClient();

  try {
    // Audit fixes batch 1, item 4 (still applies): `bookings.listing_id` is
    // `on delete cascade` (and `payments`/`booking_pickup_pins` cascade from
    // `bookings`, `conversations` cascades from `listings` too) — deleting a
    // listing with an active or paid booking would otherwise silently wipe
    // the booking, payment record, PIN, and chat history with no refund ever
    // issued and no trace anything happened. Guard: block deletion if any
    // booking against this listing is either still pending/approved, or has
    // a payments row where money has moved (or a checkout is in flight) and
    // hasn't been fully refunded. A cancelled/declined booking with no
    // non-refunded payment does not block deletion.
    const { data: listingBookings, error: bookingsCheckError } = await supabase
      .from("bookings")
      .select("id, status, payments(status)")
      .eq("listing_id", listingId);

    if (bookingsCheckError) {
      console.error("deleteListingCore: failed to check for active bookings", bookingsCheckError);
      return { status: "error", message: "Could not delete this listing. Please try again." };
    }

    const hasBlockingBooking = (listingBookings ?? []).some((booking) => {
      if (BLOCKING_BOOKING_STATUSES.has(booking.status)) {
        return true;
      }
      const payment = Array.isArray(booking.payments) ? booking.payments[0] : booking.payments;
      return payment ? BLOCKING_PAYMENT_STATUSES.has(payment.status) : false;
    });

    if (hasBlockingBooking) {
      return {
        status: "error",
        message:
          "This listing has active or paid bookings. Please resolve them (let the rental finish, or cancel/refund) before deleting.",
      };
    }

    const { data: images } = await supabase
      .from("listing_images")
      .select("storage_path")
      .eq("listing_id", listingId);

    const { data: video } = await supabase
      .from("listing_videos")
      .select("storage_path")
      .eq("listing_id", listingId)
      .maybeSingle();

    const { error } = await supabase.from("listings").delete().eq("id", listingId);

    if (error) {
      console.error(error);
      return { status: "error", message: "Could not delete this listing. Please try again." };
    }

    if (video) {
      await supabase.storage.from("listing-videos").remove([video.storage_path]);
    }

    if (images && images.length > 0) {
      await supabase.storage.from("listing-images").remove(images.map((img) => img.storage_path));
    }

    return { status: "success" };
  } catch (err) {
    console.error("deleteListingCore: unexpected error", err);
    return { status: "error", message: "Could not delete this listing. Please try again." };
  }
}
