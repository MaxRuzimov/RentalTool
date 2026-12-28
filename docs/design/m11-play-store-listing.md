# M11 — Google Play Store Listing Content (draft, ready for Max to paste into Play Console)

Status: content drafted, ready to use once the Play Console account exists. Everything below is copy/answers to paste in — nothing here requires code changes on its own (the one thing that does, the privacy policy page, is tracked separately as its own branch/PR, see MILESTONES.md M11).

Scope note: this covered Google Play only at the time it was first drafted, per Max's
then-decision to defer Apple App Store submission. Max has since expanded scope to include Apple
too — see the sibling doc `docs/design/m11b-app-store-listing.md` for everything Apple-specific
(App Store Connect copy, App Privacy questionnaire, age rating, iOS build/submit config).

**Updated 2026-12-28 (full-project health-check review)**: this doc's Data Safety answers were
written before M24 (mobile feature-parity pass: listing creation with camera/photo-library upload,
in-app chat) and before Payments Phases 1-4 (online checkout via Stripe) — the §2 table below has
been corrected to reflect the mobile app as it exists today. Still true as originally written: no
analytics/crash-reporting/ad SDK in either app, no device-location API anywhere in `apps/mobile`
(the free-text "location" field is ordinary user content, not device-derived location — see the
distinction note below the table).

## 1. Store listing copy

**App name** (Play Store max 30 characters): `RentalTool`

**Short description** (max 80 characters — currently 71):
> Rent tools from people near you in the GTA, or list your own to earn.

**Full description** (max 4,000 characters):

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

**Category**: Play Console will ask for a primary category — recommend "Lifestyle" or "House & Home" (no dedicated "marketplace/rental" category exists as of this writing; either is a defensible fit, Max's call, low-stakes and changeable later).

**Feature graphic (1024x500 px, required)**: done — `docs/design/play-store-assets/feature-graphic-1024x500.png`, produced after this doc was first drafted (see MILESTONES.md M11 history). Play's separate 512x512 hi-res store-listing icon is also done: `docs/design/play-store-assets/playstore-icon-512.png`.

**Screenshots**: not produced — this is the one asset still genuinely blocked. See §4 below for why and what's needed to close the gap.

## 2. Data safety section — draft answers

Google Play's Data Safety form asks structured questions about what your app collects/shares. Answers below are derived directly from this codebase's actual schema and dependencies (`supabase/migrations/*.sql`, `apps/web/package.json`, `apps/mobile/package.json` — verified no analytics/crash-reporting/ad SDK is present in either app as of M15).

**Does your app collect or share any of the required user data types?** Yes.

| Data type | Collected? | Shared with third parties? | Purpose | Optional for the user? |
|---|---|---|---|---|
| Email address | Yes | No | Account creation / app functionality | No (required for signup) |
| Name | Yes | No — shown to other users as part of normal app functionality (a listing owner's/reviewer's display name), not shared with outside companies | App functionality | Yes |
| Phone number | Yes | No — shared only with the other party of a specific **approved** booking, entirely within the app's own booking-approval logic, never with an outside company | App functionality | Yes |
| Photos | Yes (listing photos — uploaded via camera or photo library on mobile since M24, and via the web app) | No | App functionality (published as part of a listing, which is the point of the app) | Yes (only if the user creates a listing) |
| User-generated content (listing descriptions, reviews, chat messages) | Yes | No | App functionality | Yes / Yes |
| Precise or approximate location (device-derived, e.g. GPS) | **No** — not collected. The app has no location permission and no device-location API call anywhere in its code. | N/A | N/A | N/A |
| App activity / analytics | No (web has Sentry **error monitoring**, M23 — crash/error diagnostics only, no behavioral analytics or ad SDK; mobile has none at all) | No | Error diagnostics only, not user-behavior tracking | N/A |
| Financial / payment info | Yes (web only — online checkout via Stripe: card details are entered directly on Stripe's own hosted payment page and never touch this app's servers; the app stores only transaction metadata — amounts, status — not card numbers) | Yes, with Stripe (the payment processor, required to process the transaction) | App functionality — rental checkout | Yes (cash/in-person payment is not offered; the renter can still use the app without ever completing a paid booking) |
| Messages / in-app chat | Yes (both web and mobile, since M20/M24) | No | App functionality — renter/owner coordination | Yes |

**Important distinction to get right in the actual form**: Play's "Location" data-safety category specifically means device-derived location (GPS/network/Wi-Fi positioning) collected via a location permission — this app has none of that. The free-text "location" field a user types when creating a listing (e.g. "Etobicoke" or "North York") is ordinary user-generated app content, not the "Location" data type Play's form is asking about. Answer "Location: not collected" and don't conflate it with the free-text field.

**Is all user data encrypted in transit?** Yes — HTTPS/TLS throughout (Vercel for the web app, Supabase for the API/database, standard for both).

**Can users request their data be deleted?** Yes — via the contact email in the new privacy policy page (`/privacy`, see MILESTONES.md M11 for its implementation status). **Updated 2026-12-28**: there is still no in-app self-service "delete my account" flow. A 2026-12-28 health-check review confirmed this is no longer just a nice-to-have — Google Play now requires apps that support account creation to also offer an in-app account-deletion path (plus a web-accessible deletion option), not just an email-request process. Submitting this doc's answers as still-email-only risks the listing being rejected or flagged. This is tracked as its own follow-up phase (account deletion, web + mobile) — do not submit to Play Console until that phase is done, or until this note is otherwise resolved.

## 3. Content rating questionnaire — guidance, not a final rating

Google Play generates the actual content rating (via IARC) from a questionnaire filled out in Play Console — the answers below are what this app's actual feature set implies, so Max can fill the real form quickly, but the final rating label is assigned by IARC's system, not chosen directly.

- Violence: None.
- Sexual content: None.
- Profanity: None built into the app; user-generated text (listing descriptions, reviews) is technically unmoderated free text, so answer honestly that the app allows user-generated text content without pre-moderation (this is accurate — there's no profanity filter or review-moderation step in this codebase) — this typically nudges toward a "may contain user-generated content" flag/teen-range rating rather than an all-ages rating with no caveats, which is expected and fine for a marketplace app with free-text listings/reviews.
- Controlled substances / gambling: None.
- User interaction / sharing personal info: Yes — the app lets users exchange phone numbers (gated to approved bookings only, per §2) and see each other's names/reviews. Answer the "does your app allow users to share personal information with other users" question honestly as Yes, scoped to that specific, narrow mechanism.
- Digital purchases: None (no in-app purchases or payment feature).

## 4. What's still blocked and why (screenshots)

Update: the feature graphic and the 512x512 Play Store icon were produced in a later pass (see §1) — those are no longer blocked. The one asset still genuinely outstanding is real device screenshots.

Producing real Play-Store-quality screenshots needs either a running Android emulator/device or real design-tool output — see the mobile-engineer's M11 prep report (branch `feature/m11-play-store-prep`, merged into main) for exactly what was/wasn't achievable in this environment. This sandbox has no Android emulator available, so this remains blocked on Max: capture screenshots from his own device, or an Android Studio emulator, once he has the app running (which itself needs an EAS build — see MILESTONES.md M11 for the Expo-account status blocking that).

## 5. Sources for the Data Safety / content rating answers above

These answers were derived from reading this repo's actual code, not from external research:
- `supabase/migrations/00000000000001_init_profiles.sql` (profiles schema: email via `auth.users`, `full_name`, `avatar_url`, `phone`, `city`)
- `supabase/migrations/00000000000002_listings.sql`, `00000000000003_listing_images_bucket.sql` (listings + private photo storage)
- `apps/web/package.json`, `apps/mobile/package.json` (dependency audit — no analytics/ad/crash SDK present)
- `docs/design/m5-booking-spec.md` §3.5 and `supabase/migrations/00000000000004_bookings.sql`'s `booking_contact()` function (phone-number visibility mechanism)
- `docs/design/m8-mobile-spec.md` §4.1 (confirms mobile has no camera/photo-upload/device-location feature at all)
- `PROJECT_BRIEF.md` (no online payment in MVP scope)
