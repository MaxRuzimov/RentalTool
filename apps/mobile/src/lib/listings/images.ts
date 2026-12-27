/**
 * Mirror of apps/web/src/lib/listings/images.ts. `MAX_IMAGES` must stay in
 * sync with the server-side `enforce_max_listing_images` trigger
 * (00000000000008_enforce_max_listing_images.sql) — the trigger is the real
 * invariant; this is only for fast, friendly client-side feedback. Size/MIME
 * limits mirror the `listing-images` bucket config
 * (00000000000003_listing_images_bucket.sql: 5MB, jpeg/png/webp).
 */
export const MAX_IMAGES = 6;
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * Resolves an ImagePicker asset's MIME type, falling back to its file
 * extension, then to JPEG (what both platforms' cameras produce, and what
 * iOS transcodes HEIC to under `preferredAssetRepresentationMode:
 * Compatible`). Returns null for anything the bucket would reject (e.g. a
 * HEIC that slipped through), so it's skipped client-side with a note
 * instead of failing at upload time.
 */
export function resolveImageMimeType(mimeType: string | null | undefined, fileNameOrUri: string): string | null {
  const lower = mimeType?.toLowerCase();
  if (lower) {
    if (lower === "image/jpg") return "image/jpeg";
    return (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(lower) ? lower : null;
  }
  const ext = fileNameOrUri.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  if (EXTENSION_TO_MIME[ext]) return EXTENSION_TO_MIME[ext];
  if (ext === "heic" || ext === "heif" || ext === "gif") return null;
  return "image/jpeg";
}

export function extensionForMime(mime: string): string {
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  return ".jpg";
}
