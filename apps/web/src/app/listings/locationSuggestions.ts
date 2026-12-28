"use server";

// M19 (spec docs/design/location-autocomplete-spec.md §4.2): deliberately
// separate from ./actions.ts, which stays focused on listing CRUD mutations.
// This is an unrelated read-only helper — the only thing in this app allowed
// to call Nominatim's /search endpoint for multi-result suggestions.

import { createClient } from "@/lib/supabase/server";
import { searchLocationSuggestions } from "@/lib/listings/geocode";
import type { LocationSuggestion } from "@/components/listings/LocationAutocompleteField";

/**
 * Audit fixes batch 1, item 11: this Server Action called out to OSM
 * Nominatim (a free, usage-policy-limited external service) with zero login
 * requirement — a script hitting it in a loop risks getting Vercel's IP
 * banned from Nominatim entirely, breaking map geocoding for everyone. Now
 * requires an authenticated session, same guard convention as every other
 * action in this codebase (e.g. createBookingRequest's sessionExpired
 * check), before calling out to Nominatim at all.
 */
export async function getLocationSuggestions(query: string): Promise<LocationSuggestion[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return [];
  }

  const results = await searchLocationSuggestions(query, 5);
  return results; // shape is already { label, lat, lng } — no supabase/cache involvement (§5)
}
