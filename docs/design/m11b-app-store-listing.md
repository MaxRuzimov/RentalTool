# M11b — Apple App Store Listing Content (draft, ready for Max to paste into App Store Connect)

Status: content drafted, ready to use once an Apple Developer Program account exists ($99/year,
needs an Apple ID + is typically managed from a Mac — Max confirmed he doesn't have an Apple
Developer or Google Play account yet as of this writing). Everything below is copy/answers to
paste in — nothing here requires code changes on its own, beyond the small `eas.json`/
`app.config.ts` config additions noted in §5, which are already done.

Scope note: this is the Apple-specific sibling of `docs/design/m11-play-store-listing.md`. Max
expanded scope from Play-only to both stores; this doc covers everything App Store Connect asks
for that the Play doc doesn't already cover (the underlying facts about what the app collects/
does are identical — only the forms and character limits differ).

## 1. App Store Connect listing copy

**App name** (App Store max 30 characters — currently 10): `RentalTool`

**Subtitle** (max 30 characters — a short tagline shown under the name, Apple-specific, no Play
equivalent):
> Rent tools near you

(29 characters. Alternative if Max prefers: "Borrow & rent tools locally" — 28 characters.)

**Promotional text** (max 170 characters, Apple-specific — unlike the description, this can be
updated anytime without a new build/review):
> Need a tool for a weekend project? Browse tools near you in the GTA, request to rent, and
> connect with the owner directly. List your own tools to earn, too.

(177 chars incl. trailing — trim to fit; see note below. Suggested trimmed version, 169 chars):
> Need a tool for a weekend project? Browse tools near you in the GTA, request to rent, and
> connect with the owner. List your own tools to earn, too.

**Description** (max 4,000 characters — same body copy as the Play full description, reused
verbatim since Apple has no separate short/long split):

```
Need a tool for a weekend project but don't want to buy one you'll only use once? RentalTool connects tool owners and renters across the Greater Toronto Area, so you can borrow exactly what you need — and if you have tools sitting in your garage, list them and earn a little extra.

HOW IT WORKS
• Browse tools near you — power tools, hand tools, ladders, lawn & garden equipment, generators, and more, all in one place.
• Filter by category, location, and price to find what you need fast.
• Send a request to rent for the dates you need. The owner reviews and approves your request.
• Once approved, you get the owner's contact info to arrange pickup, drop-off, and payment directly — simple and flexible.
• Leave a review after your rental to help other renters.

FOR TOOL OWNERS
List anything you own that others might need — a pressure washer, a ladder, a generator, power tools, and more. You control your price, your availability, and who you approve. Your phone number is only shared with a renter once you've approved their specific request.

WHY RENTALTOOL
• Built for the GTA community — borrow locally instead of buying tools you'll rarely use.
• Simple request-and-approve flow, no complicated booking system.
• Ratings and reviews help you rent with confidence.
• Your contact info stays private until you approve a request.

RentalTool is in its early stages, focused on making it easy to find and request tools nearby. Have feedback? We'd love to hear it.
```

Note: the mobile app itself has no "create/edit listing" screen (that's web-only, per
`docs/design/m8-mobile-spec.md`) — the "FOR TOOL OWNERS" section above still applies to the
product as a whole (owners can manage listings from the web app and then approve/decline/message
requests from the mobile app), same as how the Play description already frames it, so no change
needed from the Play copy on this point.

**Keywords** (max 100 characters total, comma-separated, Apple-specific — these aren't shown to
users, only used for App Store search, so no need to match the description's wording):
> tool rental,rent tools,borrow,marketplace,GTA,Toronto,power tools,ladder,lawn,garden,equipment

(97 characters.)

**Category**: Apple's closest primary category to Play's "Lifestyle"/"House & Home" picks is
**Lifestyle** (secondary category optional — "Shopping" is a reasonable second choice given the
marketplace/rental nature). Same low-stakes, changeable-later call as the Play doc made.

**Support URL** (required, must be a real reachable URL): use the production site's homepage,
`https://rental-tool-web.vercel.app` — confirmed live (M10). There's no dedicated `/support` page
in this codebase (only `/privacy` exists); the homepage links to the app and the privacy policy
contains the stakeholder's contact email (`max.ruzimov@gmail.com`, see
`apps/web/src/app/privacy/page.tsx`) for anyone who needs to reach out. Good enough to pass App
Store Connect's required-field check now; a dedicated `/support` page with a contact form/FAQ
would be a nice small future polish item, not a blocker.

**Marketing URL** (optional): same homepage, `https://rental-tool-web.vercel.app`.

**Privacy Policy URL** (required): `https://rental-tool-web.vercel.app/privacy` — confirmed this
page exists and is live in the deployed web app (`apps/web/src/app/privacy/page.tsx`, written and
fact-checked against this exact codebase as of M15, see its own header comment). This is the same
page the Play Store data-safety work already relies on — no new page needed for Apple.

**App icon**: `apps/mobile/assets/images/icon.png` is already 1024×1024 PNG — meets Apple's App
Store icon requirement directly (Apple wants a single 1024×1024 master, no transparency/rounded
corners — worth a quick visual check that the source file has no alpha channel baked in before
upload, but no new asset production needed).

**Screenshots**: not produced — see §4, same genuine blocker as the Play Store's screenshots, for
an overlapping-but-distinct reason (described there).

## 2. App Privacy ("nutrition label") questionnaire — draft answers

Apple's App Privacy section in App Store Connect asks, per **data type**, whether it's collected,
whether it's linked to the user's identity, and whether it's used for tracking (Apple's specific
definition: correlating data with third-party data for advertising or sharing with a data broker —
this app does neither). Answers below map the same underlying facts as the Play Data Safety table
in `docs/design/m11-play-store-listing.md` §2 onto Apple's categories; re-derived by re-reading the
current mobile source (`apps/mobile/app/`, `apps/mobile/src/`) and `apps/mobile/package.json` to
confirm nothing drifted since M11 (confirmed: no new dependency added — `@react-native-community/
datetimepicker` is the only non-Expo-core addition since the original audit, and it's a pure UI
date-picker with no data-collection surface; still no analytics/crash-reporting/ad SDK, no
`expo-location` usage anywhere in `apps/mobile`).

**Updated 2026-12-28 (full-project health-check review)**: the table below was written before M24
(mobile feature-parity pass: listing creation with a real camera/photo-library picker, in-app
chat, Google sign-in) and before Payments Phases 1-4 (online checkout via Stripe) — corrected
below. Two submission-readiness flags worth calling out explicitly:
1. **Sign in with Apple**: mobile added "Continue with Google" in M24. Apple's App Store Review
   Guideline 4.8 requires offering an equivalent privacy-focused third-party login (typically Sign
   in with Apple) whenever a third-party login service like Google is offered — this app does not
   have Sign in with Apple yet. Confirm this is built (or Google sign-in is removed from the iOS
   build specifically) before submitting, or expect a real rejection risk.
2. **In-app account deletion** — see the Data retention note below; same submission-blocking
   concern as the Play doc.

**Does this app collect data?** Yes.

| Apple data category | Collected? | Linked to identity? | Used for tracking? | Notes |
|---|---|---|---|---|
| Contact Info → Email Address | Yes | Yes | No | Account creation / login (Supabase Auth) |
| Contact Info → Name | Yes | Yes | No | Profile `full_name`, optional, shown to other users as part of normal marketplace functionality |
| Contact Info → Phone Number | Yes | Yes | No | Profile `phone`, optional; revealed to the other party of a booking only once that specific booking is **approved**, via the same `booking_contact()` mechanism documented in the Play doc — never shared with an outside company |
| User Content → Photos or Videos | Yes | Yes | No | Listing photos — uploaded via camera or photo library on mobile since M24, and via the web app; mobile displays them either way |
| User Content → Other User Content | Yes | Yes | No | Listing descriptions, reviews, chat messages — free text, user-generated |
| Identifiers → User ID | Yes | Yes | No | Supabase Auth user id, used internally for account/session functionality only |
| Location | **No** | N/A | N/A | No location permission, no `expo-location` or any device-location API anywhere in `apps/mobile` — confirmed via repo-wide grep. The listing's free-text "location" field (e.g. "Etobicoke") is ordinary user-generated content, same clarification as the Play doc §2 makes — don't mark this as "Location" collected in Apple's form either. |
| Usage Data / Analytics | **No** | N/A | N/A | No behavioral-analytics or ad SDK integrated in `apps/mobile` |
| Financial Info | Yes (web only) | Yes | No | Online checkout via Stripe, added Payments Phases 1-4 — card details are entered on Stripe's own hosted page, never touch this app's servers; shared with Stripe as the payment processor only |
| Diagnostics (crash data, performance data) | **No** | N/A | N/A | Web has Sentry (M23, error diagnostics only); no crash-reporting SDK integrated in `apps/mobile` |
| Search History / Browsing History | **No** | N/A | N/A | No such tracking exists |
| Identifiers → Device ID | **No** | N/A | N/A | Not collected — no advertising-ID or device-fingerprinting code anywhere in `apps/mobile` |

**"Data Used to Track You" — answer No across the board.** This app does not use any data for
Apple's definition of tracking (no cross-app/cross-site correlation, no data broker sharing, no
advertising network SDK of any kind is integrated).

**Data retention / deletion**: no in-app self-service "delete my account" button exists today;
deletion happens via the documented request process at the contact email in `/privacy`.
**Updated 2026-12-28**: a health-check review confirmed this is a real submission blocker, not
just a nice-to-have — Apple App Store Review Guideline 5.1.1(v) requires apps that support account
creation to also offer in-app account deletion, not just an email-request process. Do not submit
to App Store Connect until this is built (tracked as its own follow-up phase, account deletion —
web + mobile) or this note is otherwise resolved.

## 3. Age rating questionnaire — guidance, not a final rating

Apple's App Store Connect age rating is generated from a structured questionnaire (similar spirit
to Play's IARC system, different specific wording) — same reasoning as the Play content-rating
section applies here, re-expressed in Apple's terms:

- Cartoon or Fantasy/Realistic Violence, Sexual Content/Nudity, Horror/Fear themes, Mature/
  Suggestive themes, Alcohol/Tobacco/Drug use, Gambling (simulated or real-money), Contests: all
  **None** — nothing in this app's own content touches any of these.
- **Unrestricted Web Access**: No — the app has no in-app browser/arbitrary web content.
- **User-Generated Content**: **Yes** — this is the one that matters. Listing descriptions and
  reviews are free text with no profanity filter or moderation step anywhere in this codebase
  (same honest answer as the Play doc gives). Apple's questionnaire has a dedicated "does your app
  include user-generated content" toggle for exactly this; answering Yes typically results in a
  rating in the low-to-mid range (comparable territory to Play's "may contain user-generated
  content" teen-range outcome) rather than the lowest possible all-ages rating with no caveats —
  expected and fine for a marketplace app with free-text listings/reviews, not a sign of a problem
  to fix.
- **Communication / sharing personal info with other users**: Apple's current questionnaire
  doesn't have a dedicated toggle for this the way Play's does, but it's worth noting in App Store
  Connect's optional review notes: the app lets users exchange phone numbers, gated to approved
  bookings only (per §2 above), and see each other's names/reviews.

## 4. What's still blocked and why (screenshots)

Same underlying asset gap as the Play Store doc (§4 there), but Apple's requirement is slightly
different in kind: App Store Connect needs screenshots sized for specific device classes (at
minimum, one 6.5"/6.7"-class iPhone screenshot set is required; iPad screenshots only needed if
`ios.supportsTablet` is marketed as a tablet-optimized experience, which this app's config does
set but isn't a hard requirement to supply screenshots for at submission if the app simply runs
scaled). None are produced.

Checked this environment specifically for what's possible without Max: `xcode-select -p` shows
only Xcode's Command Line Tools are installed (`/Library/Developer/CommandLineTools`), not the
full Xcode.app — `xcrun simctl` (the iOS Simulator CLI) is not available (`unable to find utility
"simctl"`), so there's no way to boot an iOS Simulator and capture screenshots in this sandbox,
the same way there was no Android emulator available for the Play Store screenshots. This is
**genuinely blocked on Max**: he'll need either a Mac with full Xcode installed (to run an iOS
Simulator or a real device via `expo run:ios` / an EAS development build) to capture these, once
he has an Apple Developer account and EAS can produce an iOS build for him to run.

## 5. Config changes made alongside this doc (no account needed for these)

- `apps/mobile/eas.json`: added `ios` blocks to the `development`/`preview` build profiles
  (`{ "simulator": true }`, so a future local build targets the Simulator rather than requiring
  real-device provisioning for day-to-day dev/testing) and to `production`
  (`{ "autoIncrement": true }`, mirroring the Android profile's remote build-number versioning —
  per current EAS/Expo SDK 57 conventions, this needs `cli.appVersionSource: "remote"`, already
  set). `production`'s `ios` block intentionally has no `distribution`/`simulator` key, so it
  defaults to a real App Store–distributable `.ipa` archive. Added an empty `submit.production.ios`
  object so `eas submit --platform ios` has a place to pick up Apple credentials (App Store
  Connect API key, or Apple ID + app-specific password) — EAS will prompt for these interactively
  the first time Max runs it with a real Apple Developer account; no credentials are invented or
  hard-coded here.
- `apps/mobile/app.config.ts`: updated the `ios.bundleIdentifier` comment, which previously said
  Apple submission was deferred — it's in scope now, so the comment was corrected. The actual
  `bundleIdentifier` value (`com.rentaltool.app`) is unchanged; it was already set and matches the
  Android `package` value, which is what we want for consistent branding across stores. **Not yet
  registered with Apple** (needs the Apple Developer Program account to exist first — same
  irreversible-after-first-publish caution the Play doc flags for the Android `package` name
  applies here too, worth a stakeholder sanity-check before the very first real App Store Connect
  app record is created, though the identifier itself looks correct and unclaimed as far as this
  repo's history shows).

## 6. Sources

Same sources as the Play doc's §5, re-verified for this pass, plus:
- `apps/mobile/app.config.ts`, `apps/mobile/eas.json` (current iOS config state before/after this
  change)
- `apps/mobile/assets/images/icon.png` (confirmed present, 1024×1024, reused as-is for the App
  Store icon)
- `apps/web/src/app/privacy/page.tsx` (confirmed `/privacy` exists, live, and already describes
  app-store distribution generically enough to cover Apple without needing an update)
- Repo-wide grep of `apps/mobile` for `camera`, `ImagePicker`, `expo-location`, `Location.` —
  zero matches, confirming no device-location/camera/photo-library code exists on mobile
- `xcode-select -p` / `xcrun simctl list devices` run in this environment, confirming no iOS
  Simulator is available here (Command Line Tools only, not full Xcode)
