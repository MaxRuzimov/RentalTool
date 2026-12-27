/**
 * One-shot cross-screen notice, consumed on the next focus of the screen
 * that reads it. Used where web would encode a post-submit outcome into a
 * redirect URL's query string (e.g. `?photoError=1` after ListingForm) but
 * mobile returns via `router.back()`, which can't carry params.
 */
export type Flash = { kind: "listingPublished"; listingId: string; photosFailed: boolean };

let pending: Flash | null = null;

export function setFlash(flash: Flash) {
  pending = flash;
}

export function takeFlash(): Flash | null {
  const flash = pending;
  pending = null;
  return flash;
}
