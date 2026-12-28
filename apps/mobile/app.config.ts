import type { ExpoConfig } from "expo/config";

// M8 spec §9: reads EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY
// from apps/mobile/.env.local (gitignored, same convention as
// apps/web/.env.local). Expo's `EXPO_PUBLIC_`-prefix env vars are
// automatically loaded from `.env.local` and inlined into the client bundle
// at build time (no extra dotenv wiring needed) — the app code below also
// reads `process.env.EXPO_PUBLIC_*` directly (see src/lib/supabase/client.ts)
// for the same reason; they're re-exposed under `extra` here too so a
// missing value fails fast at config-eval time (`expo start` / `expo build`)
// rather than only surfacing once the Supabase client tries to make a
// request.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
// Audit fixes batch 1, item 8 — see src/lib/supabase/client.ts's
// `API_BASE_URL` for why this one has an in-code default and isn't
// required like the two Supabase vars above.
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? "https://rental-tool-web.vercel.app";

if (!supabaseUrl || !supabaseAnonKey) {
  // eslint-disable-next-line no-console
  console.warn(
    "[app.config.ts] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are not set. " +
      "Copy apps/mobile/.env.local.example (or the root .env.example) to apps/mobile/.env.local " +
      "and point it at your local `supabase start` instance.",
  );
}

const config: ExpoConfig = {
  // M11: these three were leftover `create-expo-app` scaffold defaults
  // ("mobile") never updated when this project was rebranded to
  // RentalTool — `name` is the actual display name shown under the app
  // icon on the Android home screen (and what EAS pre-fills into Play
  // Console metadata), so a real device would otherwise show "mobile"
  // under the new RentalTool icon, inconsistent with all the other M11
  // branding work. `slug` (EAS project slug) and `scheme` (deep-link URL
  // scheme) were safe to rename alongside it: verified via grep that
  // there is no `extra.eas.projectId` anywhere in this file, meaning
  // this project has never been through `eas init`/linked to a real EAS
  // project identity yet, and a repo-wide grep of apps/mobile found no
  // code referencing the `mobile://` URL scheme or any deep links.
  name: "RentalTool",
  slug: "rentaltool",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "rentaltool",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    // M11/M11b: matches the Android package below. Like the Android
    // application ID, Apple treats this bundle identifier as the app's
    // permanent identity once registered in App Store Connect — chosen now
    // so it's consistent across both stores; not yet actually registered
    // with Apple (that needs Max's Apple Developer Program account first,
    // see docs/design/m11b-app-store-listing.md).
    bundleIdentifier: "com.rentaltool.app",
  },
  android: {
    // M11: Google Play requires a permanent reverse-domain application ID
    // that CANNOT be changed after the app's first published release (Play
    // Console treats it as the app's permanent identity — a rename means
    // publishing as a brand-new, zero-install-history app). Not previously
    // set anywhere in this repo (verified via `git log -p` on this file and
    // a repo-wide grep for "com.rentaltool" — no prior/reserved value
    // exists). "com.rentaltool.app" was chosen as the obvious
    // reverse-domain form of this product's name; flagged prominently here
    // and in the M11 handoff report for a stakeholder sanity-check before
    // this is ever actually published, precisely because it's irreversible.
    package: "com.rentaltool.app",
    // Android versionCode: intentionally NOT hand-set here. eas.json's
    // `cli.appVersionSource: "remote"` + the `production` build profile's
    // `autoIncrement: true` let EAS itself track and bump the versionCode
    // per build on EAS's servers — this is the current EAS/Expo SDK 57
    // convention (`eas.json` docs, "Remote version source") and is the
    // more standard, less error-prone option vs. hand-maintaining a
    // `versionCode` integer in this file (which is easy to forget to bump
    // before a build and has caused real Play Console "version code
    // already used" rejections industry-wide). If EAS's remote versioning
    // is ever abandoned in favor of local versioning, set
    // `android.versionCode: 1` here as the starting value and bump by hand
    // per release.
    adaptiveIcon: {
      backgroundColor: "#ffffff",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
  },
  web: {
    // "single" (client-only SPA), not "static" (SSG/SSR): this app has no
    // server-rendering story of its own (the session lives in
    // AsyncStorage, which doesn't exist in a Node SSR pass — see the RN
    // Supabase client in src/lib/supabase/client.ts). Web is a smoke-test
    // convenience target for this milestone (spec §5, native is the real
    // target platform), not a server-rendered web app.
    output: "single",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "@react-native-community/datetimepicker",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#ffffff",
        image: "./assets/images/splash-icon.png",
        imageWidth: 120,
      },
    ],
    // M22: Google sign-in's in-app auth session (src/lib/auth/googleSignIn.ts).
    "expo-web-browser",
    // M22: listing photos from the camera roll and camera (src/components/
    // ListingForm.tsx). These strings become iOS's NSPhotoLibraryUsageDescription /
    // NSCameraUsageDescription (App Review rejects missing/vague ones).
    // Photos only on mobile this pass (video upload deferred), so the
    // microphone permission is explicitly NOT requested — keeps
    // RECORD_AUDIO out of the Android manifest and the Play data-safety form.
    [
      "expo-image-picker",
      {
        photosPermission: "RentalTool uses your photo library so you can add photos of a tool to your listing.",
        cameraPermission: "RentalTool uses your camera so you can take photos of a tool for your listing.",
        microphonePermission: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    supabaseUrl,
    supabaseAnonKey,
    apiBaseUrl,
  },
};

export default config;
