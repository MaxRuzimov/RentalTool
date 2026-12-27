import { randomUUID } from "expo-crypto";
import { supabase } from "@/lib/supabase/client";
import { MAX_FILE_SIZE_BYTES, extensionForMime } from "@/lib/listings/images";

/**
 * Client-direct listing photo sync — port of the photo half of
 * apps/web/src/lib/listings/clientUpload.ts (docs/design/video-upload-
 * spec.md §8 addendum). Uploads go straight from the device to the
 * `listing-images` Storage bucket with the signed-in user's own session;
 * the existing `storage.objects` owner-prefix RLS, the `listing_images`
 * owner-join RLS, and the `enforce_max_listing_images` trigger (6-photo
 * cap) remain the real enforcement boundary — nothing here re-implements
 * them. Path convention is identical to web: `{owner_id}/{listing_id}/{uuid}.{ext}`.
 *
 * Video is deliberately not handled on mobile this pass (M22 scope) —
 * existing videos added on web are left untouched by a mobile edit.
 */
export type NewPhoto = { uri: string; mimeType: string };

/**
 * Reads a local picker URI (`file://` on native, `blob:` on web) into an
 * ArrayBuffer — the upload body shape Supabase's own Expo guide uses, since
 * RN's fetch can't stream a `file://` URI as a request body directly.
 */
async function readAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  return response.arrayBuffer();
}

async function uploadNewPhotos(
  ownerId: string,
  listingId: string,
  photos: NewPhoto[],
  startPosition: number,
): Promise<{ failedCount: number }> {
  let failedCount = 0;
  let position = startPosition;

  // Sequential, not parallel — same MVP tradeoff as web; also what keeps the
  // trigger's count-then-insert check race-free in practice.
  for (const photo of photos) {
    const path = `${ownerId}/${listingId}/${randomUUID()}${extensionForMime(photo.mimeType)}`;

    try {
      const body = await readAsArrayBuffer(photo.uri);
      if (body.byteLength === 0 || body.byteLength > MAX_FILE_SIZE_BYTES) {
        failedCount += 1;
        continue;
      }

      const { error: uploadError } = await supabase.storage
        .from("listing-images")
        .upload(path, body, { contentType: photo.mimeType });
      if (uploadError) {
        console.error("listing photo upload failed", uploadError);
        failedCount += 1;
        continue;
      }

      const { error: rowError } = await supabase
        .from("listing_images")
        .insert({ listing_id: listingId, storage_path: path, position });
      if (rowError) {
        // Includes the 6-photo trigger rejecting the insert.
        console.error("listing_images insert failed", rowError);
        failedCount += 1;
        await supabase.storage.from("listing-images").remove([path]);
        continue;
      }

      position += 1;
    } catch (err) {
      console.error("listing photo upload threw", err);
      failedCount += 1;
    }
  }

  return { failedCount };
}

/**
 * Same reconcile-then-upload algorithm as web's `syncImages`: remove photos
 * the user dropped (Storage object + row), renumber survivors to a
 * contiguous 0..k-1 so position 0 (the cover) always exists, then append new
 * uploads after them. Safe for create (no existing rows -> no-ops).
 */
export async function syncListingPhotos(params: {
  ownerId: string;
  listingId: string;
  keptImageIds: string[];
  newPhotos: NewPhoto[];
}): Promise<{ photosFailed: boolean }> {
  const { ownerId, listingId, keptImageIds, newPhotos } = params;

  try {
    const { data: currentImages } = await supabase
      .from("listing_images")
      .select("id, storage_path, position")
      .eq("listing_id", listingId);

    const toRemove = (currentImages ?? []).filter((img) => !keptImageIds.includes(img.id));
    let removalFailed = false;
    if (toRemove.length > 0) {
      const { error: storageError } = await supabase.storage
        .from("listing-images")
        .remove(toRemove.map((img) => img.storage_path));
      if (storageError) {
        console.error("listing photo removal (storage) failed", storageError);
        removalFailed = true;
      }
      const { error: rowError } = await supabase
        .from("listing_images")
        .delete()
        .in(
          "id",
          toRemove.map((img) => img.id),
        );
      if (rowError) {
        console.error("listing_images delete failed", rowError);
        removalFailed = true;
      }
    }

    const keptInOrder = (currentImages ?? [])
      .filter((img) => keptImageIds.includes(img.id))
      .sort((a, b) => a.position - b.position);
    for (let i = 0; i < keptInOrder.length; i++) {
      if (keptInOrder[i].position !== i) {
        await supabase.from("listing_images").update({ position: i }).eq("id", keptInOrder[i].id);
      }
    }

    const { failedCount } = await uploadNewPhotos(ownerId, listingId, newPhotos, keptInOrder.length);
    return { photosFailed: failedCount > 0 || removalFailed };
  } catch (err) {
    console.error("syncListingPhotos failed", err);
    return { photosFailed: newPhotos.length > 0 };
  }
}
