import { useRef, useState } from "react";
import { useRouter } from "expo-router";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Card from "@/components/Card";
import FormField from "@/components/FormField";
import MeshBackground from "@/components/MeshBackground";
import PrimaryButton from "@/components/PrimaryButton";
import SelectField from "@/components/SelectField";
import { Radius, Spacing, Type, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { confirmDestructive, notify } from "@/lib/confirm";
import { setFlash } from "@/lib/flash";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  createListing,
  deleteListing,
  parseListingFields,
  updateListing,
  type ListingFieldsInput,
} from "@/lib/listings/actions";
import { LISTING_CATEGORIES, PRICE_UNITS } from "@/lib/listings/categories";
import { MAX_FILE_SIZE_BYTES, MAX_IMAGES, resolveImageMimeType } from "@/lib/listings/images";
import { syncListingPhotos } from "@/lib/listings/upload";

export type ListingFormInitialImage = { id: string; url: string };

type StagedPhoto =
  | { key: string; kind: "existing"; id: string; url: string }
  | { key: string; kind: "new"; uri: string; mimeType: string };

const DEFAULT_VALUES: ListingFieldsInput = {
  title: "",
  description: "",
  category: "",
  price_amount: "",
  price_unit: "day",
  location: "",
};

let keySeq = 0;
const newKey = () => `new-${Date.now()}-${keySeq++}`;

/**
 * Create/edit listing form — mobile port of apps/web/src/components/
 * listings/ListingForm.tsx: same fields, limits, validation copy, and
 * submit flow (fields first via create/updateListing, THEN client-direct
 * photo sync, so a photo failure never loses the saved listing — surfaced as
 * a "published, but some photos failed" notice, like web's `?photoError=1`).
 *
 * Photos: "Take photo" (camera) and "Choose from library" (multi-select up
 * to the remaining slots), matching web's two M16 dropzones. 6-photo cap,
 * 5MB/JPEG-PNG-WebP limits mirrored client-side for friendly feedback; the
 * DB trigger + bucket config are the real enforcement.
 *
 * Deliberately deferred on mobile (M22 scope): video upload (web's optional
 * 60s video) and location autocomplete (free-text location works, exactly
 * as web's fallback does). Editing on mobile never touches an existing
 * web-uploaded video.
 *
 * Concept B §B.7: glass card on the gradient mesh, dashed "droppable"
 * photo slots (`border-2 border-dashed … bg-surface-muted/60`).
 */
export default function ListingForm({
  mode,
  listingId,
  initial,
  initialImages = [],
}: {
  mode: "create" | "edit";
  listingId?: string;
  initial?: ListingFieldsInput;
  initialImages?: ListingFormInitialImage[];
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const { user } = useAuth();

  const [values, setValues] = useState<ListingFieldsInput>(initial ?? DEFAULT_VALUES);
  const [photos, setPhotos] = useState<StagedPhoto[]>(
    initialImages.map((img) => ({ key: img.id, kind: "existing", id: img.id, url: img.url })),
  );
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Synchronous double-tap guard (state updates are async, a ref isn't).
  const busyRef = useRef(false);

  const atCap = photos.length >= MAX_IMAGES;
  const set = (key: keyof ListingFieldsInput) => (v: string) => setValues((prev) => ({ ...prev, [key]: v }));

  function addAssets(assets: ImagePicker.ImagePickerAsset[]) {
    const notes: string[] = [];
    const accepted: StagedPhoto[] = [];
    let remaining = MAX_IMAGES - photos.length;

    for (const asset of assets) {
      const name = asset.fileName || "A photo";
      if (remaining <= 0) {
        notes.push("Maximum 6 photos — some files were not added.");
        break;
      }
      const mimeType = resolveImageMimeType(asset.mimeType, asset.fileName ?? asset.uri);
      if (!mimeType) {
        notes.push(`${name} is not a supported photo type — skipped.`);
        continue;
      }
      if (asset.fileSize && asset.fileSize > MAX_FILE_SIZE_BYTES) {
        notes.push(`${name} is larger than 5MB — skipped.`);
        continue;
      }
      accepted.push({ key: newKey(), kind: "new", uri: asset.uri, mimeType });
      remaining -= 1;
    }

    setPhotos((prev) => [...prev, ...accepted]);
    setPhotoNote(notes.length > 0 ? notes.join(" ") : null);
  }

  async function chooseFromLibrary() {
    if (atCap) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_IMAGES - photos.length,
        // Re-encodes to JPEG well under the bucket's 5MB cap; together with
        // `Compatible`, also makes iOS hand back JPEG instead of HEIC (which
        // the listing-images bucket rejects).
        quality: 0.7,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (!result.canceled) addAssets(result.assets);
    } catch (err) {
      console.error("launchImageLibraryAsync failed", err);
      setPhotoNote("Couldn't open your photo library. Please try again.");
    }
  }

  async function takePhoto() {
    if (atCap) return;
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setPhotoNote("Camera access is off for RentalTool. You can turn it on in your device Settings.");
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
      if (!result.canceled) addAssets(result.assets);
    } catch (err) {
      console.error("launchCameraAsync failed", err);
      setPhotoNote("Couldn't open the camera. Please try again.");
    }
  }

  function removePhoto(key: string) {
    setPhotos((prev) => prev.filter((p) => p.key !== key));
  }

  async function handleSubmit() {
    if (busyRef.current) return;
    setError(null);

    // Same validation + copy as the action itself, shown before any network
    // call (web gets this from native `required`/`maxLength` + the action).
    const parsed = parseListingFields(values);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }

    busyRef.current = true;
    setSubmitting(true);
    try {
      const result = mode === "create" ? await createListing(values) : await updateListing(listingId as string, values);
      if (result.status === "error") {
        setError(result.message);
        return;
      }

      const newPhotos = photos.flatMap((p) => (p.kind === "new" ? [{ uri: p.uri, mimeType: p.mimeType }] : []));
      const keptImageIds = photos.flatMap((p) => (p.kind === "existing" ? [p.id] : []));
      let photosFailed = false;

      if (user) {
        setUploading(newPhotos.length > 0);
        const sync = await syncListingPhotos({
          ownerId: user.id,
          listingId: result.listingId,
          keptImageIds,
          newPhotos,
        });
        photosFailed = sync.photosFailed;
      } else {
        photosFailed = newPhotos.length > 0;
      }
      setUploading(false);

      if (mode === "create") {
        setFlash({ kind: "listingPublished", listingId: result.listingId, photosFailed });
        if (router.canGoBack()) router.back();
        router.navigate("/my-listings");
      } else {
        if (photosFailed) {
          await notify("Changes saved", "Your listing was updated, but some photo changes failed. Please try again.");
        }
        if (router.canGoBack()) router.back();
        else router.navigate("/my-listings");
      }
    } catch (err) {
      console.error("ListingForm submit failed", err);
      setError(
        mode === "create"
          ? "Could not publish your listing. Please try again."
          : "Could not save changes. Please try again.",
      );
    } finally {
      busyRef.current = false;
      setSubmitting(false);
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!listingId || busyRef.current) return;
    const confirmed = await confirmDestructive({
      title: "Delete this listing?",
      message: "This cannot be undone.",
      confirmText: "Delete",
      cancelText: "Cancel",
    });
    if (!confirmed) return;

    busyRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    const result = await deleteListing(listingId);
    busyRef.current = false;
    setDeleting(false);
    if (result.status === "error") {
      setDeleteError(result.message);
      return;
    }
    if (router.canGoBack()) router.back();
    router.navigate("/my-listings");
  }

  const submitLabel =
    mode === "create" ? (submitting ? "Publishing…" : "Publish listing") : submitting ? "Saving…" : "Save changes";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}
    >
      <MeshBackground />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Card variant="glass" style={styles.card}>
          <Text accessibilityRole="header" style={[Type.h1, { color: colors.foreground }]}>
            {mode === "create" ? "List a tool" : "Edit listing"}
          </Text>

          <FormField
            label="Title"
            value={values.title}
            onChangeText={set("title")}
            maxLength={TITLE_MAX}
            placeholder="e.g. DeWalt 20V Cordless Drill"
          />

          <FormField
            label="Description"
            value={values.description}
            onChangeText={set("description")}
            maxLength={DESCRIPTION_MAX}
            multiline
            numberOfLines={6}
            showCount
            placeholder="Condition, accessories included, pickup instructions…"
          />

          <SelectField
            label="Category"
            value={values.category || undefined}
            options={LISTING_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            placeholder="Select a category"
            allowEmpty={false}
            onChange={(v) => set("category")(v ?? "")}
          />

          <View style={styles.priceRow}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Price"
                prefix="$"
                value={values.price_amount}
                onChangeText={set("price_amount")}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
            </View>
            <View style={{ flex: 1 }}>
              <SelectField
                label="Per"
                value={values.price_unit}
                options={PRICE_UNITS.map((u) => ({ value: u.value, label: u.label }))}
                placeholder="day"
                allowEmpty={false}
                onChange={(v) => set("price_unit")(v ?? "day")}
              />
            </View>
          </View>

          <FormField
            label="Location"
            value={values.location}
            onChangeText={set("location")}
            placeholder="e.g. Etobicoke, ON"
          />

          <View style={{ gap: Spacing.sm }}>
            <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "500" }}>Photos</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Listings with at least one photo get far more interest — add one if you can.
            </Text>

            <View style={styles.dropRow}>
              {(
                [
                  { label: "Take photo", icon: "camera-outline", onPress: takePhoto },
                  { label: "Choose from library", icon: "image-multiple-outline", onPress: chooseFromLibrary },
                ] as const
              ).map((slot) => (
                <Pressable
                  key={slot.label}
                  onPress={slot.onPress}
                  disabled={atCap || submitting}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: atCap || submitting }}
                  style={({ pressed }) => [
                    styles.dropzone,
                    {
                      borderColor: pressed ? colors.primary : colors.borderStrong,
                      backgroundColor: pressed ? withAlpha(colors.primary, 0.05) : withAlpha(colors.surfaceMuted, 0.6),
                      opacity: atCap ? 0.5 : 1,
                    },
                  ]}
                >
                  <MaterialCommunityIcons name={slot.icon} size={22} color={colors.muted} />
                  <Text style={{ color: colors.muted, fontSize: 13, textAlign: "center" }}>
                    {atCap ? "Maximum 6 photos." : slot.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {photoNote && <Text style={{ color: colors.error, fontSize: 12 }}>{photoNote}</Text>}

            {photos.length > 0 && (
              <View style={styles.grid}>
                {photos.map((photo, index) => (
                  <View key={photo.key} style={[styles.tile, { borderColor: colors.border }]}>
                    <Image source={{ uri: photo.kind === "existing" ? photo.url : photo.uri }} style={styles.tileImage} />
                    {index === 0 && (
                      <View style={[styles.coverTag, { backgroundColor: colors.primary }]}>
                        <Text style={{ color: colors.primaryForeground, fontSize: 10, fontWeight: "700" }}>Cover</Text>
                      </View>
                    )}
                    <Pressable
                      onPress={() => removePhoto(photo.key)}
                      disabled={submitting}
                      accessibilityRole="button"
                      accessibilityLabel="Remove photo"
                      hitSlop={8}
                      style={styles.removeButton}
                    >
                      <MaterialCommunityIcons name="close" size={14} color="#ffffff" />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>

          {uploading && <Text style={{ color: colors.muted, fontSize: 12 }}>Uploading photos…</Text>}
          {error && (
            <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 14 }}>
              {error}
            </Text>
          )}

          <PrimaryButton title={submitLabel} onPress={handleSubmit} disabled={submitting || deleting} loading={submitting} />

          {mode === "edit" && listingId && (
            <View style={[styles.deleteRow, { borderTopColor: colors.border }]}>
              <Pressable
                onPress={handleDelete}
                disabled={deleting || submitting}
                accessibilityRole="button"
                hitSlop={8}
                style={{ alignSelf: "flex-start", opacity: deleting ? 0.5 : 1 }}
              >
                <Text style={{ color: colors.error, fontSize: 14, fontWeight: "600" }}>
                  {deleting ? "Deleting…" : "Delete listing"}
                </Text>
              </Pressable>
              {deleteError && <Text style={{ color: colors.error, fontSize: 14 }}>{deleteError}</Text>}
            </View>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  card: { gap: Spacing.lg, padding: Spacing.xl },
  priceRow: { flexDirection: "row", gap: Spacing.md },
  dropRow: { flexDirection: "row", gap: Spacing.sm },
  dropzone: {
    flex: 1,
    height: 96,
    borderWidth: 2,
    borderStyle: "dashed",
    borderRadius: Radius.inner,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: Spacing.sm,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  tile: {
    width: "31%",
    aspectRatio: 1,
    borderRadius: Radius.thumb,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  tileImage: { width: "100%", height: "100%" },
  coverTag: {
    position: "absolute",
    left: 6,
    bottom: 6,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  removeButton: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.lg, gap: Spacing.xs },
});
