/**
 * Listing mutations (create/update/delete) — port of
 * apps/web/src/app/listings/actions.ts's validation, copy, and flow,
 * adapted to run on-device against the RN Supabase client instead of inside
 * a Next.js Server Action (same convention as src/lib/bookings/actions.ts
 * and src/lib/reviews/actions.ts). The listings RLS policies
 * (`auth.uid() = owner_id` on insert/update/delete,
 * 00000000000002_listings.sql) and the table's check constraints remain the
 * real enforcement boundary; the checks below exist to produce web's exact
 * friendly copy before a round-trip.
 *
 * Like web post-M16, create/update are fields-only — photos are synced
 * separately by the caller (see `syncListingPhotos` in ./upload) after the
 * row exists.
 */
import { supabase } from "@/lib/supabase/client";
import { LISTING_CATEGORIES, PRICE_UNITS } from "@/lib/listings/categories";
import { geocodeForListing, normalizeLocationKey } from "@/lib/listings/geocode";

export type ListingActionState = { status: "success"; listingId: string } | { status: "error"; message: string };
export type DeleteListingState = { status: "success" } | { status: "error"; message: string };

export type ListingFieldsInput = {
  title: string;
  description: string;
  category: string;
  price_amount: string;
  price_unit: string;
  location: string;
};

type ParsedListingFields = {
  title: string;
  description: string;
  category: string;
  price_amount: number;
  price_unit: string;
  location: string;
};

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 2000;

const CATEGORY_VALUES = new Set<string>(LISTING_CATEGORIES.map((c) => c.value));
const PRICE_UNIT_VALUES = new Set<string>(PRICE_UNITS.map((u) => u.value));

const COPY = {
  sessionExpired: "Your session has expired. Please log in again.",
  createFailed: "Could not publish your listing. Please try again.",
  updateFailed: "Could not save changes. Please try again.",
  deleteFailed: "Could not delete this listing. Please try again.",
  noEditPermission: "You do not have permission to edit this listing.",
  noDeletePermission: "You do not have permission to delete this listing.",
};

/** Same rules + copy as web's `parseListingFields`, in the same order. */
export function parseListingFields(input: ListingFieldsInput): { values: ParsedListingFields } | { error: string } {
  const title = input.title.trim();
  const description = input.description.trim();
  const category = input.category.trim();
  const priceAmountRaw = input.price_amount.trim();
  const price_unit = input.price_unit.trim();
  const location = input.location.trim();

  if (!title || title.length > TITLE_MAX) {
    return { error: "Title is required and must be 100 characters or fewer." };
  }
  if (!description || description.length > DESCRIPTION_MAX) {
    return { error: "Description is required and must be 2000 characters or fewer." };
  }
  if (!CATEGORY_VALUES.has(category)) {
    return { error: "Please select a category." };
  }
  const price_amount = Number(priceAmountRaw);
  if (!priceAmountRaw || !Number.isFinite(price_amount) || price_amount <= 0) {
    return { error: "Price must be a number greater than 0." };
  }
  if (!PRICE_UNIT_VALUES.has(price_unit)) {
    return { error: "Please select a price unit." };
  }
  if (!location) {
    return { error: "Location is required." };
  }

  return { values: { title, description, category, price_amount, price_unit, location } };
}

export async function createListing(input: ListingFieldsInput): Promise<ListingActionState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "error", message: COPY.sessionExpired };

    const parsed = parseListingFields(input);
    if ("error" in parsed) return { status: "error", message: parsed.error };

    // M17 parity: geocode + jitter, never blocking (null/null is valid).
    const { lat, lng } = await geocodeForListing(parsed.values.location);

    const { data: listing, error } = await supabase
      .from("listings")
      .insert({ owner_id: user.id, ...parsed.values, lat, lng })
      .select("id")
      .single();

    if (error || !listing) {
      console.error(error);
      return { status: "error", message: COPY.createFailed };
    }
    return { status: "success", listingId: listing.id };
  } catch (err) {
    console.error("createListing: unexpected error", err);
    return { status: "error", message: COPY.createFailed };
  }
}

export async function updateListing(listingId: string, input: ListingFieldsInput): Promise<ListingActionState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "error", message: COPY.sessionExpired };

    const { data: existing } = await supabase
      .from("listings")
      .select("id, owner_id, location, lat, lng")
      .eq("id", listingId)
      .maybeSingle();

    if (!existing || existing.owner_id !== user.id) {
      return { status: "error", message: COPY.noEditPermission };
    }

    const parsed = parseListingFields(input);
    if ("error" in parsed) return { status: "error", message: parsed.error };

    // Same rule as web: only re-geocode (and re-roll the jitter) when the
    // location text actually changed.
    const locationChanged =
      normalizeLocationKey(parsed.values.location) !== normalizeLocationKey(existing.location ?? "");
    const { lat, lng } = locationChanged
      ? await geocodeForListing(parsed.values.location)
      : { lat: existing.lat, lng: existing.lng };

    const { error } = await supabase
      .from("listings")
      .update({ ...parsed.values, lat, lng })
      .eq("id", listingId);

    if (error) {
      console.error(error);
      return { status: "error", message: COPY.updateFailed };
    }
    return { status: "success", listingId };
  } catch (err) {
    console.error("updateListing: unexpected error", err);
    return { status: "error", message: COPY.updateFailed };
  }
}

/**
 * Same order as web's `deleteListing`: read the Storage paths first (the
 * rows cascade away with the listing), delete the row (RLS owner-only), then
 * best-effort remove the photo + video objects. Video objects added on web
 * are removed too, so a mobile delete never orphans them.
 */
export async function deleteListing(listingId: string): Promise<DeleteListingState> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "error", message: COPY.sessionExpired };

    const { data: existing } = await supabase
      .from("listings")
      .select("id, owner_id")
      .eq("id", listingId)
      .maybeSingle();
    if (!existing || existing.owner_id !== user.id) {
      return { status: "error", message: COPY.noDeletePermission };
    }

    // Audit fixes batch 1, item 4: `bookings.listing_id` is `on delete
    // cascade` (and `payments`/`booking_pickup_pins` cascade from
    // `bookings`, `conversations` from `listings` too) — deleting a listing
    // with an active or paid booking would silently wipe the booking,
    // payment record, PIN, and chat history with no refund ever issued.
    // Block deletion if any booking for this listing is still active
    // (`pending`/`approved`) or has a payment that's moved/in-flight money
    // that hasn't been fully refunded.
    const BLOCKING_BOOKING_STATUSES = new Set(["pending", "approved"]);
    const BLOCKING_PAYMENT_STATUSES = new Set(["pending", "succeeded", "transferred", "partially_refunded"]);

    const { data: listingBookings, error: bookingsCheckError } = await supabase
      .from("bookings")
      .select("id, status, payments(status)")
      .eq("listing_id", listingId);

    if (bookingsCheckError) {
      console.error("deleteListing: failed to check for active bookings", bookingsCheckError);
      return { status: "error", message: COPY.deleteFailed };
    }

    const hasBlockingBooking = (listingBookings ?? []).some((booking) => {
      if (BLOCKING_BOOKING_STATUSES.has(booking.status)) return true;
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

    const { data: images } = await supabase.from("listing_images").select("storage_path").eq("listing_id", listingId);
    const { data: video } = await supabase
      .from("listing_videos")
      .select("storage_path")
      .eq("listing_id", listingId)
      .maybeSingle();

    const { error } = await supabase.from("listings").delete().eq("id", listingId);
    if (error) {
      console.error(error);
      return { status: "error", message: COPY.deleteFailed };
    }

    if (video) {
      await supabase.storage.from("listing-videos").remove([video.storage_path]);
    }
    if (images && images.length > 0) {
      await supabase.storage.from("listing-images").remove(images.map((img) => img.storage_path));
    }
    return { status: "success" };
  } catch (err) {
    console.error("deleteListing: unexpected error", err);
    return { status: "error", message: COPY.deleteFailed };
  }
}
