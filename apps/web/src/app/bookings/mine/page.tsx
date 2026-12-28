import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signImageUrls } from "@/lib/listings/storage";
import BookingListingRow from "@/components/bookings/BookingListingRow";
import CancelBookingButton from "@/components/bookings/CancelBookingButton";
import PayNowButton from "@/components/bookings/PayNowButton";
import ContactInfo from "@/components/bookings/ContactInfo";
import PickupPinBox from "@/components/bookings/PickupPinBox";
import PickedUpBadge from "@/components/bookings/PickedUpBadge";
import ReviewRowSlot from "@/components/reviews/ReviewRowSlot";
import EmptyState from "@/components/ui/EmptyState";
import { todayISODate } from "@/lib/bookings/pricing";

const BROWSE_BUTTON =
  "flex h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-all duration-200 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

type BookingRow = {
  id: string;
  listing_id: string;
  start_date: string;
  end_date: string;
  status: string;
  locked_price_amount: number | null;
  locked_price_unit: string | null;
  listings: { title: string; price_amount: number; price_unit: string; category: string } | null;
};

// Route protection (spec §5): server-side redirect, same pattern as
// /listings/mine and /profile.
export default async function MyBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ requestSent?: string }>;
}) {
  const { requestSent } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirectTo=/bookings/mine");
  }

  const { data: bookingsData } = await supabase
    .from("bookings")
    .select(
      "id, listing_id, start_date, end_date, status, locked_price_amount, locked_price_unit, listings(title, price_amount, price_unit, category)",
    )
    .eq("renter_id", user.id)
    .order("created_at", { ascending: false });

  const bookings = (bookingsData ?? []) as unknown as BookingRow[];

  const listingIds = bookings.map((b) => b.listing_id);
  const { data: covers } =
    listingIds.length > 0
      ? await supabase
          .from("listing_images")
          .select("listing_id, storage_path")
          .in("listing_id", listingIds)
          .eq("position", 0)
      : { data: [] as { listing_id: string; storage_path: string }[] };

  const urlByPath = await signImageUrls(
    supabase,
    (covers ?? []).map((c) => c.storage_path),
  );
  const coverByListingId = new Map(
    (covers ?? []).map((c) => [c.listing_id, urlByPath.get(c.storage_path) ?? null]),
  );

  // Phone visibility (spec §3.5): only fetched for approved bookings, via
  // the booking-scoped booking_contact() RPC — not a general profile query.
  const approvedIds = bookings.filter((b) => b.status === "approved").map((b) => b.id);
  const contactByBookingId = new Map<string, { full_name: string | null; phone: string | null }>();
  await Promise.all(
    approvedIds.map(async (id) => {
      const { data } = await supabase.rpc("booking_contact", { booking_id: id });
      const row = data?.[0];
      if (row) contactByBookingId.set(id, row);
    }),
  );

  // Review row state (M6 spec §7.1) — own reviews are always readable via
  // RLS's "Reviewers can view their own reviews" policy regardless of the
  // listing's current status, so a single query covers every row on this
  // page.
  const { data: reviewRows } = await supabase
    .from("reviews")
    .select("booking_id, rating, comment")
    .eq("renter_id", user.id);
  const reviewByBookingId = new Map(
    (reviewRows ?? []).map((r) => [r.booking_id, { rating: r.rating, comment: r.comment }]),
  );
  const today = todayISODate();

  // Payment status (payments-spec-phase2.md §6.3) — left-join style: read
  // via this page's own RLS-scoped select (payments_select_participant
  // already permits it, same "renter reads their own" shape as every other
  // query on this page), decide "Pay now" / "Resume payment" / nothing per
  // row below.
  const bookingIds = bookings.map((b) => b.id);
  const { data: paymentRows } =
    bookingIds.length > 0
      ? await supabase.from("payments").select("booking_id, status").in("booking_id", bookingIds)
      : { data: [] as { booking_id: string; status: string }[] };
  const paymentByBookingId = new Map((paymentRows ?? []).map((p) => [p.booking_id, p.status]));

  // Pickup-PIN reveal (payments-spec-phase4.md §5) — only fetched for rows
  // where the renter is actually eligible to see one (approved + non-hourly
  // + payment succeeded, same scoping as showPayNow above), via the
  // booking-scoped booking_pickup_pin() RPC (§2's SECURITY DEFINER
  // boundary) — never a general table read.
  const pinEligibleIds = bookings
    .filter(
      (b) =>
        b.status === "approved" &&
        (b.locked_price_unit ?? b.listings?.price_unit) !== "hour" &&
        paymentByBookingId.get(b.id) === "succeeded",
    )
    .map((b) => b.id);
  const pinByBookingId = new Map<string, string>();
  await Promise.all(
    pinEligibleIds.map(async (id) => {
      const { data } = await supabase.rpc("booking_pickup_pin", { booking_id: id });
      if (data) pinByBookingId.set(id, data);
    }),
  );

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
      <div className="relative mb-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-primary/15 via-surface-muted to-accent/10 px-4 py-6 sm:px-6 sm:py-8">
        <div
          className="pointer-events-none absolute -top-16 -left-10 h-56 w-56 rounded-full bg-primary/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-16 -right-10 h-56 w-56 rounded-full bg-accent/20 blur-3xl"
          aria-hidden="true"
        />

        <h1 className="relative font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          My bookings
        </h1>

        <div className="relative mt-3 text-sm font-medium">
          <span className="font-bold text-foreground">My requests</span>
          <span className="mx-2 text-zinc-400">·</span>
          <Link
            href="/bookings/owner-requests"
            className="text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
          >
            Requests to me
          </Link>
        </div>
      </div>

      {requestSent && (
        <p className="mt-6 rounded-2xl bg-success-bg px-4 py-3 text-sm text-success-foreground">
          Request sent! The owner will respond soon.
        </p>
      )}

      {bookings.length === 0 ? (
        <div className="mt-8">
          <EmptyState icon={CalendarClock} title="You haven't requested to rent anything yet.">
            <Link href="/listings" className={BROWSE_BUTTON}>
              Browse listings
            </Link>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-8 flex flex-col gap-3">
          {bookings.map((booking) => {
            const listing = booking.listings;
            if (!listing) return null;
            // Audit fixes batch 1, item 3: prefer the price locked onto the
            // booking at request time over the listing's live price, so an
            // owner editing the listing's price afterward never makes this
            // page contradict what checkout.ts actually charges/charged.
            const displayPriceAmount = booking.locked_price_amount ?? listing.price_amount;
            const displayPriceUnit = booking.locked_price_unit ?? listing.price_unit;
            // M14 fix: an `approved` booking whose rental period has already
            // ended shouldn't still offer "Cancel request" — the rental
            // already happened. `today` (todayISODate(), computed once above
            // in the fixed America/Toronto zone — never `new Date()`/
            // `toISOString()`, which is the exact UTC bug M5 fixed) is the
            // same "today" used for this page's review-eligibility check
            // just below, so the two never disagree about whether a booking
            // is still ongoing.
            const canCancel =
              booking.status === "pending" ||
              (booking.status === "approved" && booking.end_date >= today);
            const contact = contactByBookingId.get(booking.id);

            // Pay now / Resume payment (spec §6.3) — only on an approved
            // row with no `succeeded` payments row yet. hourly-priced
            // listings have no checkout flow this phase (§4), so no button
            // is shown for them either (createCheckoutSession would reject
            // it anyway; this just avoids showing a button that always
            // errors).
            const paymentStatus = paymentByBookingId.get(booking.id);
            const showPayNow =
              booking.status === "approved" &&
              paymentStatus !== "succeeded" &&
              // Phase 4 fix: `transferred` is a second terminal "already
              // paid" status (payments-spec-phase4.md — a payout can now
              // release before `end_date`, via confirmPickup, so a
              // transferred payment can coexist with a still-`approved`,
              // not-yet-ended booking). Without this, "Pay now" would
              // reappear on an already-paid-and-paid-out booking.
              paymentStatus !== "transferred" &&
              displayPriceUnit !== "hour";
            const isPaid = paymentStatus === "succeeded" || paymentStatus === "transferred";

            // Pickup PIN / picked-up indicator (payments-spec-phase4.md §5)
            // — additive, independent of the review/contact slot below.
            // `pinByBookingId` was only populated for eligible rows above
            // (still `succeeded`, not yet `transferred`), so a present pin
            // here already implies eligibility; no re-check needed.
            const pin = pinByBookingId.get(booking.id);
            const pickupNode =
              paymentStatus === "transferred" ? (
                <PickedUpBadge />
              ) : pin ? (
                <PickupPinBox pin={pin} ownerName={contactByBookingId.get(booking.id)?.full_name ?? null} />
              ) : undefined;

            // Review slot (spec §7.1) — mutually exclusive with the M5
            // ContactInfo line in the same slot: contact only shows while
            // `approved` and still ongoing; review only shows once the
            // rental is over (exact eligibility predicate mirrored from
            // spec §2 / RLS / createReview: end_date < today, not <=).
            const existingReview = reviewByBookingId.get(booking.id) ?? null;
            const reviewEligible =
              !existingReview && booking.status === "approved" && booking.end_date < today;
            const showReviewSlot = Boolean(existingReview) || reviewEligible;

            return (
              <BookingListingRow
                key={booking.id}
                listingId={booking.listing_id}
                listingTitle={listing.title}
                coverUrl={coverByListingId.get(booking.listing_id) ?? null}
                startDate={booking.start_date}
                endDate={booking.end_date}
                priceAmount={displayPriceAmount}
                priceUnit={displayPriceUnit}
                category={listing.category}
                status={booking.status}
                actions={
                  showPayNow || canCancel ? (
                    <div className="flex flex-col items-end gap-2">
                      {showPayNow && (
                        <PayNowButton
                          bookingId={booking.id}
                          hasPendingSession={paymentStatus === "pending"}
                        />
                      )}
                      {canCancel && <CancelBookingButton bookingId={booking.id} />}
                    </div>
                  ) : undefined
                }
                contact={
                  showReviewSlot || booking.status === "approved" || pickupNode ? (
                    <>
                      {showReviewSlot ? (
                        <ReviewRowSlot
                          bookingId={booking.id}
                          eligible={reviewEligible}
                          review={existingReview}
                        />
                      ) : booking.status === "approved" ? (
                        <ContactInfo
                          fullName={contact?.full_name ?? null}
                          phone={contact?.phone ?? null}
                          isPaid={isPaid}
                        />
                      ) : null}
                      {pickupNode}
                    </>
                  ) : undefined
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
