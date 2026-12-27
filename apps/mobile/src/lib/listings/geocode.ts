import { supabase } from "@/lib/supabase/client";

/**
 * Port of apps/web/src/lib/listings/geocode.ts's `geocodeLocation` +
 * `jitterCoordinates` (M17, docs/design/location-map-spec.md §3/§4), so a
 * listing created or re-located from the mobile app gets the same
 * privacy-jittered lat/lng — and therefore the same detail-page map and
 * browse map-view pin on web — as one created on web. Without this, every
 * mobile-created listing would silently be missing from web's map features.
 *
 * Same contract as web: checks the shared `geocode_cache` table first
 * (authenticated read/append RLS, see 00000000000009_listing_location_map.sql),
 * falls back to OSM Nominatim with the same query biasing and 5s timeout,
 * and NEVER throws — every failure resolves to `null`, and a `null` result
 * never blocks listing creation/editing.
 *
 * Note: on react-native-web, browsers refuse to let scripts set
 * `User-Agent` (forbidden header) — the header is honored on iOS/Android,
 * which is the real target; the web build is a smoke-test target only.
 */
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "RentalTool-GTA-Mobile/1.0 (https://rental-tool-web.vercel.app)";
const TIMEOUT_MS = 5000;

type LatLng = { lat: number; lng: number };

export function normalizeLocationKey(locationText: string): string {
  return locationText.trim().toLowerCase();
}

export async function geocodeLocation(locationText: string): Promise<LatLng | null> {
  const locationKey = normalizeLocationKey(locationText);
  if (!locationKey) return null;

  try {
    const { data: cached, error: cacheError } = await supabase
      .from("geocode_cache")
      .select("lat, lng")
      .eq("location_key", locationKey)
      .maybeSingle();

    if (cacheError) {
      console.error("geocodeLocation: cache lookup failed", cacheError);
    } else if (cached) {
      return { lat: cached.lat, lng: cached.lng };
    }
  } catch (err) {
    // Cache is a pure optimization — fall through to Nominatim.
    console.error("geocodeLocation: cache lookup threw", err);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let result: LatLng | null = null;
  try {
    const query = `${locationText}, Ontario, Canada`;
    const url = `${NOMINATIM_URL}?format=json&limit=1&countrycodes=ca&q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error("geocodeLocation: Nominatim returned non-200", response.status);
      return null;
    }

    const body = (await response.json()) as { lat?: string; lon?: string }[];
    const first = Array.isArray(body) ? body[0] : undefined;
    const lat = first ? Number(first.lat) : NaN;
    const lng = first ? Number(first.lon) : NaN;
    if (!first || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    result = { lat, lng };
  } catch (err) {
    console.error("geocodeLocation: Nominatim request failed", err);
    return null;
  } finally {
    clearTimeout(timeout);
  }

  try {
    const { error: insertError } = await supabase
      .from("geocode_cache")
      .insert({ location_key: locationKey, lat: result.lat, lng: result.lng });
    if (insertError) {
      console.error("geocodeLocation: cache insert failed", insertError);
    }
  } catch (err) {
    console.error("geocodeLocation: cache insert threw", err);
  }

  return result;
}

const METERS_PER_DEGREE_LAT = 111_320;
const JITTER_MIN_METERS = 150;
const JITTER_MAX_METERS = 300;

/** Identical to web's `jitterCoordinates` — 150–300m in a random bearing. */
export function jitterCoordinates({ lat, lng }: LatLng): LatLng {
  const distanceMeters = JITTER_MIN_METERS + Math.random() * (JITTER_MAX_METERS - JITTER_MIN_METERS);
  const bearingRadians = Math.random() * 2 * Math.PI;
  const metersPerDegreeLng = METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const deltaLat = (distanceMeters * Math.cos(bearingRadians)) / METERS_PER_DEGREE_LAT;
  const deltaLng = metersPerDegreeLng === 0 ? 0 : (distanceMeters * Math.sin(bearingRadians)) / metersPerDegreeLng;
  return { lat: lat + deltaLat, lng: lng + deltaLng };
}

export async function geocodeForListing(location: string): Promise<{ lat: number | null; lng: number | null }> {
  const raw = await geocodeLocation(location);
  if (!raw) return { lat: null, lng: null };
  const jittered = jitterCoordinates(raw);
  return { lat: jittered.lat, lng: jittered.lng };
}
