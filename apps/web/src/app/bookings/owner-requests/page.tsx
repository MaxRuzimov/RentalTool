import Link from "next/link";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signImageUrls } from "@/lib/listings/storage";
import BookingListingRow from "@/components/bookings/BookingListingRow";
import CancelBookingButton from "@/components/bookings/CancelBookingButton";
import ApproveDeclineButtons from "@/components/bookings/ApproveDeclineButtons";
import ContactInfo from "@/components/bookings/ContactInfo";
import PaymentBadge from "@/components/bookings/PaymentBadge";
import ConfirmPickupForm from "@/components/bookings/ConfirmPickupForm";
import PickedUpBadge from "@/components/bookings/PickedUpBadge";
import EmptyState from "@/components/ui/EmptyState";
import { todayISODate } from "@/lib/bookings/pricing";

type BookingRow = {
  id: string;
  listing_id: string;
  renter_id: string;
  start_date: string;
  end_date: string;
  status: string;
  locked_price_amount: number | null;
  locked_price_unit: string | null;
  listings: {
    title: string;
    price_amount: number;
    price_unit: string;
    category: string;
    owner_id: string;
  } | null;
};

// Route protection (spec §6): server-side redirect, same pattern as
// /bookings/mine and /listings/mine.
export default async function OwnerRequestsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirectTo=/bookings/owner-requests");
  }

  // `listings!inner` + filtering on the embedded column restricts this to
  // bookings on listings this user owns — without it, RLS's OR'd
  // select policies would also let through bookings where this user is
  // merely the *renter* on someone else's listing, which don't belong on
  // this page.
  const { data: bookingsData } = await supabase
    .from("bookings")
    .select(
      "id, listing_id, renter_id, start_date, end_date, status, locked_price_amount, locked_price_unit, listings!inner(title, price_amount, price_unit, category, owner_id)",
    )
    .eq("listings.owner_id", user.id)
    .order("created_at", { ascending: false });

  const bookings = (bookingsData ?? []) as unknown as BookingRow[];

  const listingIds = [...new Set(bookings.map((b) => b.listing_id))];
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

  const renterIds = [...new Set(bookings.map((b) => b.renter_id))];
  const { data: renterProfiles } =
    renterIds.length > 0
      ? await supabase.from("public_profiles").select("id, full_name").in("id", renterIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const renterNameById = new Map((renterProfiles ?? []).map((p) => [p.id, p.full_name]));

  // Phone visibility (spec §3.5): only fetched for approved bookings, via
  // the booking-scoped booking_contact() RPC.
  const approvedIds = bookings.filter((b) => b.status === "approved").map((b) => b.id);
  const contactByBookingId = new Map<string, { full_name: string | null; phone: string | null }>();
  await Promise.all(
    approvedIds.map(async (id) => {
      const { data } = await supabase.rpc("booking_contact", { booking_id: id });
      const row = data?.[0];
      if (row) contactByBookingId.set(id, row);
    }),
  );

  const pending = bookings.filter((b) => b.status === "pending");
  const history = bookings.filter((b) => b.status !== "pending");
  const today = todayISODate();

  // Payment status, read-only for the owner's own visibility (spec §6.3) —
  // same RLS-scoped "payments_select_participant" read as /bookings/mine,
  // no action button here (the owner can't pay on the renter's behalf).
  const bookingIds = bookings.map((b) => b.id);
  const { data: paymentRows } =
    bookingIds.length > 0
      ? await supabase.from("payments").select("booking_id, status").in("booking_id", bookingIds)
      : { data: [] as { booking_id: string; status: string }[] };
  const paymentByBookingId = new Map((paymentRows ?? []).map((p) => [p.booking_id, p.status]));

  function renderRow(booking: BookingRow, section: "pending" | "history") {
    const listing = booking.listings;
    if (!listing) return null;

    // Audit fixes batch 1, item 3: prefer the price locked onto the
    // booking at request time over the listing's live price, so this page
    // never contradicts what checkout.ts actually charges/charged.
    const displayPriceAmount = booking.locked_price_amount ?? listing.price_amount;
    const displayPriceUnit = booking.locked_price_unit ?? listing.price_unit;

    const topLabel = renterNameById.get(booking.renter_id) || "A renter";
    const contact = contactByBookingId.get(booking.id);

    // Read-only payment visibility (spec §6.3) — no action button, the
    // owner can't pay on the renter's behalf. Hourly-priced listings have
    // no checkout flow this phase (§4), so the badge is skipped for them
    // rather than showing a permanently-stuck "Awaiting payment".
    const showPaymentBadge = booking.status === "approved" && displayPriceUnit !== "hour";
    const paymentStatus = paymentByBookingId.get(booking.id);
    // Phase 4 fix: `transferred` is also a "paid" state (a payout can now
    // release before end_date, via confirmPickup, so this coexists with a
    // still-`approved` booking) — without this the badge would regress to
    // "Awaiting payment" the moment a payout actually went out.
    const isPaid = paymentStatus === "succeeded" || paymentStatus === "transferred";

    // Pickup-PIN confirmation (payments-spec-phase4.md §5) — same
    // eligibility as the payment badge, further scoped to "not yet
    // transferred" for the form, and to "transferred" for the indicator
    // that replaces it.
    const showConfirmPickupForm = showPaymentBadge && paymentStatus === "succeeded";
    const showPickedUpBadge = showPaymentBadge && paymentStatus === "transferred";

    let cancelOrApprove: ReactNode;
    if (section === "pending") {
      cancelOrApprove = <ApproveDeclineButtons bookingId={booking.id} />;
    } else if (booking.status === "approved" && booking.end_date >= today) {
      // M14 fix: same "already-ended rentals can't be cancelled" rule as
      // /bookings/mine — see the comment there. Owners hit the exact same
      // stale-button bug on their own "Cancel" action for a completed
      // rental, so this needs the identical fix, not just the renter side.
      cancelOrApprove = <CancelBookingButton bookingId={booking.id} />;
    }

    const actions: ReactNode =
      showPaymentBadge || cancelOrApprove ? (
        <div className="flex flex-col items-end gap-2">
          {showPaymentBadge && <PaymentBadge paid={isPaid} />}
          {showConfirmPickupForm && <ConfirmPickupForm bookingId={booking.id} />}
          {showPickedUpBadge && <PickedUpBadge />}
          {cancelOrApprove}
        </div>
      ) : undefined;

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
        topLabel={topLabel}
        actions={actions}
        contact={
          booking.status === "approved" ? (
            <ContactInfo
              fullName={contact?.full_name ?? null}
              phone={contact?.phone ?? null}
              isPaid={isPaid}
            />
          ) : undefined
        }
      />
    );
  }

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
          Requests to me
        </h1>

        <div className="relative mt-3 text-sm font-medium">
          <Link
            href="/bookings/mine"
            className="text-accent underline-offset-2 hover:underline hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
          >
            My requests
          </Link>
          <span className="mx-2 text-zinc-400">·</span>
          <span className="font-bold text-foreground">Requests to me</span>
        </div>
      </div>

      {bookings.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={Inbox}
            title="No booking requests yet."
            description="Requests to rent your listings will show up here."
          />
        </div>
      ) : (
        <>
          <section className="mt-8">
            <h2 className="text-lg font-semibold text-foreground">Pending requests</h2>
            {pending.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">No pending requests.</p>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                {pending.map((b) => renderRow(b, "pending"))}
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-lg font-semibold text-foreground">History</h2>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">No past requests yet.</p>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                {history.map((b) => renderRow(b, "history"))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
