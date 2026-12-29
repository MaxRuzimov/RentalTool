/**
 * Account-deletion spec (docs/design/account-deletion-spec.md) — shared core
 * for in-app "delete my account," same shape as `cancelBookingCore.ts`: a
 * plain function taking an already-authenticated `userId`, service-role
 * client throughout, callable from both a web Server Action
 * (apps/web/src/app/profile/actions.ts's `deleteAccount`) and a mobile-facing
 * bearer-token Route Handler (apps/web/src/app/api/account/delete/route.ts).
 *
 * Core constraint (spec, read in full before touching this file): account
 * deletion NEVER deletes or lets Postgres cascade-delete `auth.users` or
 * `profiles` — every FK from those tables (`listings.owner_id`,
 * `bookings.renter_id`, `reviews.renter_id`, `conversations.*`,
 * `messages.sender_id`, `favorites.user_id`, `stripe_accounts.user_id`) is
 * `ON DELETE CASCADE`, and `payments`/`booking_pickup_pins` cascade from
 * `bookings` in turn — actually deleting the row would silently destroy
 * every payment/booking/Stripe-linkage record tied to this user, including
 * the counterparty's own booking history. Instead: anonymize `profiles` in
 * place (same id, nulled personal fields, `deleted_at` set) and ban
 * `auth.users` via Supabase's admin API so the person can never log in
 * again. `bookings`, `payments`, `booking_pickup_pins`, `reviews`,
 * `messages`, `conversations`, `stripe_accounts` are left exactly as they
 * are — they now point at an anonymized (not deleted) profile id.
 *
 * Known, acceptable limitation (documented, not silently hidden): banning
 * revokes the ability to get a *new* session, but an access token issued
 * *before* the ban (another device, a background tab) keeps working under
 * RLS until it naturally expires (Supabase's default JWT lifetime, ≤1 hour)
 * — Supabase's ban check happens at login/token-refresh, not inside RLS
 * itself. The session on the device that requested deletion is explicitly
 * signed out as the very next step by the caller (`deleteAccount`), closing
 * that window immediately for the common case. Fully closing it would mean
 * rotating/denylisting individual JWTs — out of scope this round.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { deleteListingCore } from "@/lib/listings/deleteListingCore";

export type DeleteAccountCoreResult = {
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

const BLOCKED_MESSAGE =
  "You have active or unpaid bookings — please resolve them (let the rental finish, or cancel) before deleting your account.";

const GENERIC_ERROR_MESSAGE = "Could not delete your account. Please try again.";

function hasBlockingBooking(
  bookings: { id: string; status: string; payments: { status: string }[] | { status: string } | null }[],
): boolean {
  return bookings.some((booking) => {
    if (BLOCKING_BOOKING_STATUSES.has(booking.status)) {
      return true;
    }
    const payment = Array.isArray(booking.payments) ? booking.payments[0] : booking.payments;
    return payment ? BLOCKING_PAYMENT_STATUSES.has(payment.status) : false;
  });
}

export async function deleteAccountCore(userId: string): Promise<DeleteAccountCoreResult> {
  const supabase = createServiceClient();

  try {
    // Account-wide guard (spec's "Guard: when deletion must be blocked"),
    // same blocking predicate as deleteListingCore's per-listing guard,
    // checked on both sides of every booking this user is party to:
    //   - as renter: bookings where renter_id = userId
    //   - as owner: bookings against any listing where owner_id = userId
    const { data: renterBookings, error: renterBookingsError } = await supabase
      .from("bookings")
      .select("id, status, payments(status)")
      .eq("renter_id", userId);

    if (renterBookingsError) {
      console.error("deleteAccountCore: failed to check renter-side bookings", renterBookingsError);
      return { status: "error", message: GENERIC_ERROR_MESSAGE };
    }

    const { data: ownedListings, error: ownedListingsError } = await supabase
      .from("listings")
      .select("id")
      .eq("owner_id", userId);

    if (ownedListingsError) {
      console.error("deleteAccountCore: failed to look up owned listings", ownedListingsError);
      return { status: "error", message: GENERIC_ERROR_MESSAGE };
    }

    const listingIds = (ownedListings ?? []).map((listing) => listing.id);

    let ownerBookings: { id: string; status: string; payments: { status: string }[] | { status: string } | null }[] = [];
    if (listingIds.length > 0) {
      const { data, error: ownerBookingsError } = await supabase
        .from("bookings")
        .select("id, status, payments(status)")
        .in("listing_id", listingIds);

      if (ownerBookingsError) {
        console.error("deleteAccountCore: failed to check owner-side bookings", ownerBookingsError);
        return { status: "error", message: GENERIC_ERROR_MESSAGE };
      }
      ownerBookings = data ?? [];
    }

    if (hasBlockingBooking(renterBookings ?? []) || hasBlockingBooking(ownerBookings)) {
      return { status: "error", message: BLOCKED_MESSAGE };
    }

    // Guard cleared on both sides — now safe to hard-delete every listing
    // this user owns (reusing the exact same per-listing guard/delete/
    // storage-cleanup logic as the web "delete listing" flow; it will find
    // no blocking bookings this time, since we just checked account-wide).
    // Stop at the first failure rather than proceeding to anonymize/ban with
    // listings half-deleted.
    for (const listingId of listingIds) {
      const result = await deleteListingCore(listingId);
      if (result.status === "error") {
        console.error("deleteAccountCore: failed to delete listing", listingId, result.message);
        return { status: "error", message: result.message ?? GENERIC_ERROR_MESSAGE };
      }
    }

    const { error: favoritesError } = await supabase.from("favorites").delete().eq("user_id", userId);
    if (favoritesError) {
      console.error("deleteAccountCore: failed to delete favorites", favoritesError);
      return { status: "error", message: GENERIC_ERROR_MESSAGE };
    }

    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        full_name: null,
        avatar_url: null,
        phone: null,
        city: null,
        deleted_at: new Date().toISOString(),
      })
      .eq("id", userId);

    if (profileError) {
      console.error("deleteAccountCore: failed to anonymize profile", profileError);
      return { status: "error", message: GENERIC_ERROR_MESSAGE };
    }

    // Supabase's accepted syntax for an effectively-permanent ban (~100
    // years) — first use of `.auth.admin.*` in this codebase, but the same
    // service-role trust boundary already used for `payments` writes.
    const { error: banError } = await supabase.auth.admin.updateUserById(userId, {
      ban_duration: "876000h",
    });

    if (banError) {
      console.error("deleteAccountCore: failed to ban user", banError);
      return { status: "error", message: GENERIC_ERROR_MESSAGE };
    }

    return { status: "success" };
  } catch (err) {
    console.error("deleteAccountCore: unexpected error", err);
    return { status: "error", message: GENERIC_ERROR_MESSAGE };
  }
}
