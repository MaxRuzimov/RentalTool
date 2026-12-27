# Site-Wide Visual Redesign — 3 Concepts

Status: spec only, for stakeholder comparison — **do not implement**. Supersedes the
browse-page-only brief this started as: scope is now every major page/surface in
`apps/web`, as 3 complete, internally-consistent visual systems (not 3 one-off page
treatments). Max's explicit steer: the current app reads as "juda oddiy" (very plain) —
these 3 concepts are deliberately pushed toward bold, nameable, screenshot-able character,
not a safe "more shadow, more rounded corners" polish pass.

Pick one concept, then an engineer implements it end-to-end from that concept's sections.

## 0. What stays fixed across all 3 concepts (non-negotiable baseline)

- **Palette stays orange/navy.** No new brand hue is introduced by any concept — every
  bold move below (color-blocking, duotone, gradients) recombines `--primary`/`--accent`
  and the existing neutrals/semantics from `docs/design/design-system.md` §1. This is a
  character pass on top of that palette, not a rebrand.
- **Ambient soft-glow background** (`layout.tsx`'s two blurred corner glows) and the
  **frosted sticky header** (`Header.tsx`'s `sticky top-0 z-10 bg-background/70
  backdrop-blur-md`) are the baseline every concept extends, not replaces. Each concept
  below has a short "Header/nav" note for the small extensions it makes (e.g. an active-tab
  indicator, a bolder wordmark treatment) — the header's structure, auth-state logic, and
  core classes are untouched.
- **Implementable in Tailwind v4 + plain CSS, no exotic runtime deps.** `clip-path`,
  `mask-image`, CSS gradients, `next/font/google` display fonts, `transform`/`filter`
  transitions — all standard CSS, zero new npm packages beyond a second Google Font per
  concept (same zero-runtime-cost mechanism already used for Inter, see design-system.md
  §2.1).
- **Data contracts unchanged everywhere.** No concept requires new DB columns, new queries,
  or new props beyond what each page already fetches today (confirmed by reading
  `listings/page.tsx`, `listings/[id]/page.tsx`, `messages/page.tsx`, `MessageThread.tsx`,
  `MessagesNavLink.tsx`, and `design-system.md`'s full page-by-page inventory of every other
  page in scope). Where a concept references "category icon," that's the same
  `categoryIcons.ts` addition for all 3 (below, §0.2) — one small new file, nothing else.
- **Accessibility baseline unchanged**: every interactive element keeps a
  `focus-visible:ring-2 focus-visible:ring-primary` (or `-ring-danger` / `-ring-accent`
  where a concept's own hover language uses that color) ring; body text stays Inter at
  unchanged sizes/line-height (display fonts, where used, are headings/prices/labels only —
  **never** paragraph body copy, descriptions, form values, or chat bubbles, all of which
  stay Inter for sustained readability); color contrast for text-on-color-block sections is
  called out per concept where it's non-obvious.
- **Breakpoints**: same two steps as today, `sm:` (640px) / `lg:` (1024px).

### 0.1 Pages/surfaces every concept must cover

1. Browse/listings (`/listings`) — filter bar, List/Map toggle, card grid (photo + no-photo states)
2. Listing detail (`/listings/[id]`) — gallery, info layout, map, "Message owner"/"Request to rent" CTAs, contact-reveal callout
3. Auth (`/login`, `/signup`)
4. Listing create/edit (`ListingForm.tsx` — fields + photo/video dropzone)
5. Bookings (`/bookings/mine`, `/bookings/owner-requests`) — request rows, status pills, approved-booking callout
6. Messages/chat (`/messages` inbox, `/messages/[id]` thread, composer, header unread badge + toast)
7. Profile (`/profile`)
8. Header/nav (extension notes only, per above)

### 0.2 Shared new file: category → icon map

Used by all 3 concepts wherever a category needs an icon (card placeholders, detail-page
meta row, filter bar). One addition, not duplicated per concept:

```ts
// apps/web/src/lib/listings/categoryIcons.ts
import {
  Drill, Hammer, LadderIcon, Sprout, SprayCan, Zap,
  Car, Construction, PaintRoller, Wrench, Cable, Truck, PartyPopper, Package,
} from "lucide-react";

export const CATEGORY_ICON: Record<string, LucideIcon> = {
  power_tools: Drill, hand_tools: Hammer, ladders_access: LadderIcon,
  lawn_garden: Sprout, cleaning_pressure_washers: SprayCan, generators_power: Zap,
  automotive: Car, construction_heavy_equipment: Construction, painting: PaintRoller,
  plumbing: Wrench, electrical: Cable, moving_hauling: Truck, party_event: PartyPopper,
  other: Package,
};
```
(Assumption: verify exact icon names against the installed `lucide-react` version; swap
any renamed icon for the nearest visual equivalent — not a blocking design decision.)

---

## Concept A — "Job-Site Grain" (warm, tactile, industrial)

**The one-liner**: this app should feel like a well-made toolbox, not a SaaS dashboard.
**Screenshot test**: chamfered (corner-cut) card plates, thick confident borders, condensed
all-caps industrial type for headings/prices/labels, a faint pegboard-dot texture in
section backgrounds, snappy "stamped" micro-interactions. Recognizable without the logo
because nothing else in this space uses cut corners + condensed caps + dot-grain together.

### A.1 Typography

Display face: **Oswald** (Google Font, condensed/industrial, reads as stenciled
job-site signage), used *only* for page `<h1>`s, section `<h2>`s, prices, button labels,
and status-pill text — never body copy, descriptions, or chat bubbles (those stay Inter,
per §0).

```tsx
// layout.tsx — add alongside the existing Inter import
import { Oswald } from "next/font/google";
const oswald = Oswald({ variable: "--font-oswald", subsets: ["latin"], weight: ["500", "700"] });
// html className: `${inter.variable} ${oswald.variable} h-full antialiased`
```
```css
/* globals.css @theme inline — add */
--font-display: var(--font-oswald);
```
Usage: `font-display uppercase tracking-wide` on headings/prices (e.g. `<h1
className="font-display text-3xl font-bold uppercase tracking-wide text-foreground
sm:text-4xl">`). Oswald is dense/narrow, so headline sizes can run slightly larger than
Inter would (`text-3xl`→`text-4xl` reads as the same visual weight Inter would at
`text-2xl`→`text-3xl`) without wrapping awkwardly.

### A.2 Color usage

Primary orange becomes a **block**, not just a button fill: section headers on key pages
(listing detail's price block, the booking-approved callout, the auth-card header strip)
get a solid `bg-primary` band with `text-primary-foreground`, rather than orange appearing
only as isolated CTA pixels. Navy (`--accent`) is reserved for the chamfered "plate"
border/outline treatment on secondary panels (map container, owner card) — i.e. orange =
"action happening here," navy = "information plate." Status pills keep their existing
semantic hues (§4.7 of design-system.md) — not restyled in hue, only in shape (§A.4).

### A.3 Signature shape language — chamfered plates

Two opposite corners of every card/panel/button are cut at 45°, like a stamped steel
plate or a toolbox corner guard. Implemented with a CSS clip-path utility class (plain CSS,
no plugin):

```css
/* globals.css — one reusable utility */
.chamfer {
  clip-path: polygon(
    16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px
  );
}
.chamfer-sm {
  clip-path: polygon(
    10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px
  );
}
```
Applied via `className="chamfer border-2 border-line-strong bg-surface"` in place of
`rounded-2xl border border-line bg-surface` wherever today's spec says "card shell." Buttons
use `chamfer-sm` (smaller cut, since they're smaller elements) instead of `rounded-full` —
this is the single biggest structural break from the rest of the app's rounded language,
and is Concept A's defining, recognizable signature. (`rounded-full` is kept *only* for the
List/Map toggle's track and true circular elements like avatars — a cut-corner avatar would
look broken — so there's one deliberate exception, noted once here.)

Secondary texture: a near-invisible pegboard-dot pattern on large flat surfaces (filter
bar, auth-page background, empty states) —
```css
background-image: radial-gradient(var(--line) 1px, transparent 1px);
background-size: 16px 16px;
```
at low opacity, applied as `bg-[radial-gradient(var(--line)_1px,transparent_1px)]
[background-size:16px_16px]` — reads as "pegboard" texture, reinforces the workshop
identity without needing an image asset.

### A.4 Elevation & motion

- Resting elevation: `border-2 border-line-strong` (no shadow at rest — the thick border
  *is* the depth cue, consistent with "stamped metal," not "floating paper").
- Hover (cards, buttons): `hover:-translate-y-0.5 hover:rotate-[-0.5deg] hover:border-primary
  hover:shadow-[4px_4px_0_0_var(--color-primary)]` — a small, deliberate tilt + a hard-edged
  offset "stamped shadow" (not a soft blur — a solid-color offset block shadow is a classic
  "industrial sticker/badge" cue and is cheap to render, just a `box-shadow` with 0 blur).
  Duration: `transition-all duration-150 ease-out` — snappy, mechanical, not languid.
- Active/press: `active:translate-y-0 active:rotate-0 active:shadow-none` — the shadow
  "disappears" on press, like a plate being pushed flush, `duration-75`.
- Status pills get the same `chamfer-sm` cut instead of `rounded-full`, text goes
  `uppercase tracking-wide font-display text-[11px]` instead of today's `text-xs
  font-medium` — reads as a stenciled stock-tag.

### A.5 Component kit

- **Primary button**: `chamfer-sm inline-flex h-10 items-center justify-center bg-primary
  px-6 font-display text-sm font-bold uppercase tracking-wide text-primary-foreground
  transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[3px_3px_0_0_var(--color-accent)]
  active:translate-y-0 active:shadow-none`
- **Secondary/outline button**: `chamfer-sm border-2 border-line-strong bg-transparent px-6
  font-display text-sm font-bold uppercase tracking-wide text-foreground
  hover:border-accent hover:text-accent`
- **Text link**: unchanged from design-system.md §4.2 (`text-accent underline` — Inter, not
  display font; links inside body text shouldn't shout in condensed caps).
- **Inputs**: `chamfer-sm border-2 border-line bg-transparent px-3 py-2 text-sm
  text-foreground focus-visible:border-primary` — same shape language extends to form
  fields, corners cut instead of `rounded-lg`.
- **Card shell**: `chamfer border-2 border-line-strong bg-surface` (§A.3).
- **Status pill**: `chamfer-sm inline-flex items-center px-2.5 py-0.5 font-display text-[11px]
  font-bold uppercase tracking-wide` + existing semantic bg/text token pair.
- **Avatar**: stays circular (`rounded-full`) — the one deliberate exception to the chamfer
  rule, noted in §A.3.

### A.6 Page applications

**Browse (`/listings`)**: Filter bar becomes one `chamfer border-2 border-line-strong
bg-surface` plate with the pegboard-dot background at very low opacity, `p-5`. Each filter
field is a chamfered input (§A.5). List/Map toggle keeps `rounded-full` (exception noted
above — a toggle track reads fine rounded, and gives one soft-shape "breather" against all
the hard corners). Card grid: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5`; each
`ListingCard` is a `chamfer` plate, image `aspect-[4/3]` cropped to the same chamfer via
`overflow-hidden` on the parent, price shown as a small `bg-primary chamfer-sm px-2 py-1
font-display text-xs font-bold uppercase text-primary-foreground` tag overlaid bottom-left
on the photo (a "price tag," literally). **No-photo state**: pegboard-dot background fill
+ centered category icon (from §0.2) in `text-primary/60` at `h-10 w-10`, plus the category
label underneath in `font-display uppercase tracking-wide text-xs text-zinc-500` — reads as
"empty pegboard hook," thematically consistent rather than a generic gray box.

**Listing detail**: Hero photo keeps `aspect-video` but the whole image block is wrapped
`chamfer overflow-hidden`; thumbnail strip below unchanged (small images, chamfer would be
illegible at `h-20 w-20`, kept `rounded-lg`). Price becomes a **full color-block band**:
`bg-primary chamfer px-5 py-3` containing `font-display text-2xl font-bold uppercase
text-primary-foreground` price + unit, sitting directly under the title (this replaces
today's plain `<p className="text-lg font-medium">`) — the single highest-impact "branded"
moment on this page. Owner card and Location/map card both become `chamfer border-2
border-line-strong` plates. "Message owner" (outline button) and the `RequestToRentForm`'s
submit (primary button) both use the §A.5 button kit. Contact-reveal / "This is your
listing" note: unchanged copy, Inter body text (not display font — it's a plain
informational sentence).

**Auth (`/login`, `/signup`)**: Card becomes a `chamfer border-2 border-line-strong
bg-surface p-8` plate centered on a `bg-surface-muted` page with the pegboard-dot texture
behind it at very low opacity. `<h1>` in `font-display uppercase tracking-wide`. Inputs per
§A.5. Submit button per §A.5 (`h-11`, unchanged height tier per design-system.md's explicit
"don't revisit height" rule).

**Listing create/edit form**: Same card treatment as auth. Photo/video dropzone: border
becomes `border-2 border-dashed border-line-strong chamfer hover:border-primary` (chamfered
dropzone reads as a "drop slot," consistent with the plate motif). Category/price-unit
`<select>`s per §A.5 input kit.

**Bookings (`/bookings/mine`, `/bookings/owner-requests`)**: `BookingListingRow` becomes a
`chamfer border-2 border-line-strong` plate; `StatusBadge` per §A.5's chamfered pill.
Approved-upcoming-booking success banner (today `bg-success-bg text-success-foreground`)
gets the same color-block treatment as the detail page's price band — full-width
`chamfer px-4 py-3` solid tint, not just a soft pastel background, so it reads as a bold
"confirmed" stamp rather than a quiet notice. `ApproveDeclineButtons`: Approve = primary
button kit, Decline = outline-destructive variant (`chamfer-sm border-2 border-danger/50
text-danger hover:bg-danger-bg`).

**Messages/chat**: Inbox rows (`messages/page.tsx`'s per-conversation `<div>`) become
`chamfer border-2 border-line-strong` plates (avatar stays circular per the exception).
Unread-count pill: `chamfer-sm` instead of `rounded-full`, same as every other badge in
this concept. Thread view (`MessageThread.tsx`): the message-list container becomes
`chamfer border-2 border-line-strong`; individual chat bubbles **stay `rounded-2xl`**, not
chamfered — chat bubbles are the one other deliberate exception (a chamfered speech bubble
reads as illegible/hostile at that small conversational scale; rounded bubbles are a
near-universal, instantly-legible "this is a chat message" convention worth keeping even in
an otherwise-chamfered system). Composer input: chamfered per §A.5, send button per §A.5
primary. Header toast (`MessagesNavLink`'s fixed bottom-right card): `chamfer border-2
border-line-strong bg-surface shadow-[4px_4px_0_0_var(--color-primary)]` — same stamped-
shadow language as card hover, at rest (a toast is transient/attention-grabbing, so it
earns the hard shadow even unhovered).

**Profile**: Same card/input/button treatment as auth — no new patterns needed.

**Header/nav extension**: Wordmark gets `font-display uppercase tracking-wide` (was plain
Inter `font-semibold`); the little wrench-in-circle icon mark keeps `rounded-full` (another
circular exception, intentional — a brand mark reads fine round, and provides contrast
against the chamfered content below it); active nav-link state (new, since today nothing
marks "current page" at all) gets a small `bg-primary` chamfered underline-tag rather than
color alone — optional nice-to-have, not required for parity with today.

---

## Concept B — "Signal" (crisp modern marketplace, confident color-blocking + depth)

**The one-liner**: a bold, airy, big-type marketplace that leans into the orange/navy pair
as a real identity system — large geometric display numerals for price, soft glass
surfaces layered over gradient-mesh color blocks, and a signature **overlapping medallion**
(a circular price/rating chip that breaks the card's own edge) as the one recurring shape
every screenshot will share.

### B.1 Typography

Display face: **Space Grotesk** (Google Font, geometric sans with a distinctive single-
story `a`/quirky `g` — pairs cleanly with Inter body copy since both are sans, but reads as
a deliberate, slightly offbeat choice rather than "default Inter everywhere"). Used for
`<h1>`s, prices, the wordmark, and the medallion's numeral — not body copy.

```tsx
import { Space_Grotesk } from "next/font/google";
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"], weight: ["500", "700"] });
```
`--font-display: var(--font-space-grotesk);` in `@theme inline`, same mechanism as Concept
A. Usage: `font-display font-bold tracking-tight` (tight tracking, not wide/uppercase —
opposite rhythm from Concept A, deliberately, since these 3 should feel different from each
other even at a glance).

### B.2 Color usage

Confident **color-blocked section bands**, not just accent dots: page `<h1>` zones sit on
a full-bleed soft gradient-mesh band (`bg-gradient-to-br from-primary/15 via-surface-muted
to-accent/10`, large blurred radial shapes behind — an evolution of `layout.tsx`'s existing
two corner glows, made into a deliberate *compositional* element on key pages rather than
ambient background noise). Buttons and the price medallion are the only *solid* fills;
everything else uses soft, tinted glass (`bg-surface/70 backdrop-blur-md`). Duotone
placeholder treatment (§B.4) is the other confident color move — a real two-tone
orange→navy gradient standing in for a missing photo, not a neutral gray box.

### B.3 Signature shape language — the overlapping medallion

A circular badge (`rounded-full`, solid `bg-primary` or `bg-surface` with a `ring-4
ring-background`) is positioned so it visually breaks out of its parent card's edge,
`absolute -top-4 -right-4` or `-bottom-4 -left-4` depending on context — used for: the price
on a listing card, the average-star-rating on the listing detail page, and the unread-count
badge in the header/inbox (already circular today — this concept just gives it the
"breaking the edge" positioning treatment it doesn't have yet). Card/panel shells themselves
go *larger*-radius than today, `rounded-[1.75rem]` (not `rounded-2xl`), reinforcing a soft,
pill-adjacent language that the hard circular medallion then punctuates. This
soft-shell/hard-circle contrast is Concept B's recognizable signature, parallel to how
Concept A pairs hard chamfers with soft circular exceptions, inverted.

### B.4 No-photo duotone placeholder

Full diagonal duotone wash across the whole tile — `bg-gradient-to-br from-accent/90
via-accent/40 to-primary/80` (dark navy → orange, not a subtle tint, a real duotone image
substitute) with the category icon rendered in flat white (`text-white/90`) at large scale
centered — reads as a deliberately art-directed placeholder (like a Spotify/Apple-Music
"no art" tile), not an empty state. Because this is a stronger color statement than the
other 2 concepts' placeholders, double-check contrast: white icon on the darkest point of
the gradient (navy `--accent`, `#1e3a5f` light / tinted appropriately dark) comfortably
passes for a decorative icon (not text, so WCAG text-contrast rules don't strictly apply,
but the icon should still read clearly — verified by eye against the navy stop, acceptable).

### B.5 Elevation & motion

- Resting: no border at all on cards — `shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_-4px_rgba(0,0,0,0.08)]`
  (a soft, two-layer "ambient + contact" shadow — more considered than a flat `shadow-sm`).
- Hover: `hover:scale-[1.015] hover:shadow-[0_4px_8px_rgba(0,0,0,0.08),0_16px_40px_-8px_rgba(0,0,0,0.16)]`,
  `transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]` — slow, fluid, "soft
  spring" easing (a named standard easing curve, not an invented bounce), deliberately the
  most languid of the 3 concepts' motion systems.
- The medallion additionally gets its own micro-interaction: `group-hover:rotate-6
  group-hover:scale-110 transition-transform duration-300` — a small playful wobble
  independent of the card's own hover scale, reinforcing it as a distinct "badge" element.
- Buttons: `hover:brightness-110 active:scale-[0.97]`, `duration-200`.

### B.6 Component kit

- **Primary button**: `inline-flex h-10 items-center justify-center rounded-full bg-primary
  px-6 font-display text-sm font-bold text-primary-foreground shadow-sm transition-all
  duration-200 hover:brightness-110 active:scale-[0.97]`
- **Secondary/outline**: `rounded-full border border-line bg-surface/70 backdrop-blur-md
  px-6 text-sm font-medium text-foreground hover:bg-surface`
- **Inputs**: `rounded-2xl border border-line bg-surface/60 backdrop-blur-sm px-4 py-2.5
  text-sm focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20`
  (slightly more rounded than today's `rounded-lg`, matching the shell's larger radius)
- **Card shell**: `rounded-[1.75rem] bg-surface shadow-[...]` (no border, §B.5)
- **Medallion badge**: `absolute flex h-14 w-14 items-center justify-center rounded-full
  bg-primary font-display text-sm font-bold text-primary-foreground ring-4 ring-background
  shadow-md`
- **Status pill**: `rounded-full px-3 py-1 text-xs font-bold` + semantic token pair
  (shape unchanged from today, this concept's differentiation is cards/shells, not pills)
- **Avatar**: `rounded-full ring-2 ring-background` (the ring makes it read as "sitting on
  top of" whatever's behind it, consistent with the medallion's layered-depth language)

### B.7 Page applications

**Browse (`/listings`)**: Page opens with a shallow gradient-mesh band behind the `<h1>` +
filter bar (§B.2), filter bar itself is a `rounded-[1.75rem] bg-surface/70 backdrop-blur-md
shadow-sm p-5` glass panel. Cards: `rounded-[1.75rem]` shell, `aspect-[4/3]` photo,
**price medallion** positioned `absolute -bottom-4 right-4` overlapping the photo/content
boundary (a circle breaking out of the image's bottom edge into the text area below) showing
the price amount large + unit small underneath in the same circle. No-photo state: full
duotone wash (§B.4). Grid: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6` (slightly wider
gap than other concepts — the bigger radius + medallion overlap needs more breathing room
so medallions never visually collide between adjacent cards).

**Listing detail**: Hero image `rounded-[1.75rem]`; the average-star-rating becomes a small
medallion (`-top-4 left-6`, overlapping the image's bottom edge from underneath,
`bg-surface` not `bg-primary`, showing the numeral e.g. "4.8" in `font-display`) instead of
plain inline stars+text (stars still render *inside* the medallion at a small size below
the numeral). Price sits in its own `rounded-2xl bg-gradient-to-r from-primary/10 to-transparent
px-5 py-4` soft band (not a hard solid block like Concept A — soft gradient tint, consistent
with this concept's "glass over gradient" language). Owner card and map card:
`rounded-[1.75rem] bg-surface/70 backdrop-blur-md shadow-sm`. "Message owner" = outline
button kit, `RequestToRentForm` submit = primary button kit.

**Auth**: Card `rounded-[1.75rem] bg-surface/80 backdrop-blur-md shadow-[...]` sitting on
the gradient-mesh page background (this is where the mesh reads most "hero-like," since
auth pages are otherwise content-sparse). `<h1>` in `font-display font-bold tracking-tight`.

**Listing create/edit**: Same glass-card shell. Dropzone: `rounded-2xl border-2 border-dashed
border-line bg-surface-muted/60 hover:border-primary hover:bg-primary/5` — softer, more
"droppable cloud" feeling than Concept A's chamfered slot.

**Bookings**: `BookingListingRow` → `rounded-[1.75rem]` glass shell, `shadow-sm`. Approved-
booking callout: soft gradient band `bg-gradient-to-r from-success/10 to-transparent
rounded-2xl`, not a flat solid pastel — consistent with this concept's "gradient, not flat
fill" color language. `ApproveDeclineButtons`: Approve = primary kit, Decline = `rounded-full
border border-danger/30 text-danger hover:bg-danger-bg` (shape updated to match the rest of
this concept's pill language, otherwise unchanged from design-system.md).

**Messages/chat**: Inbox rows: `rounded-[1.75rem]` glass shell; unread badge gets the
"breaking the edge" medallion treatment — `absolute -top-1.5 -right-1.5` overlapping the
avatar's own corner (today it sits inline after the name; this moves it to overlap the
avatar circle itself, a small but very on-brand placement change). Thread view: message
list container `rounded-[1.75rem] bg-surface/60 backdrop-blur-sm`; bubbles stay `rounded-2xl`
(same exception reasoning as Concept A — chat bubbles are a universal convention,
independent of the system's signature shape). Composer input + send button per §B.6.
Header toast: `rounded-[1.75rem] bg-surface/90 backdrop-blur-md shadow-[0_8px_24px_-4px_rgba(0,0,0,0.16)]`,
slides/fades in (`transition-all duration-300`, enter via a simple opacity+translate-y
CSS transition — no new animation library needed).

**Profile**: Avatar preview gets the `ring-2 ring-background` badge treatment from §B.6;
otherwise same glass-card shell as auth.

**Header/nav extension**: Wordmark in `font-display font-bold tracking-tight`. The
existing pending-request / unread-message pill badges (already circular) get the
`ring-2 ring-background` treatment so they read as "medallions" consistent with the rest of
the system — smallest possible diff for maximum thematic consistency. Active nav-link
(new): a soft `bg-primary/10 rounded-full px-2 py-0.5` pill behind the current page's link
text, rather than Concept A's hard underline-tag.

---

## Concept C — "Field Notes" (bold graphic editorial, color-blocked + diagonal cut)

**The one-liner**: treat the marketplace like a printed classifieds/zine — oversized serif
display numerals for price, bold navy/orange color-blocked bands behind headers, and a
signature **diagonal ticket-notch corner** (like a torn ticket stub) on every card and
button. The most graphically confident / highest-contrast of the 3 concepts.

### C.1 Typography

Display face: **Fraunces** (Google Font, a "wonky"/high-contrast optical-size serif —
dramatic at display sizes, very on-trend for boutique/editorial brands, and the only serif
among the 3 concepts' display choices, which is itself a strong differentiator at a glance).
Used for page `<h1>`s, the price numeral (large, e.g. `text-5xl`, with the `/day` unit in
small Inter beside it), and pull-quote-style section headers. Body stays Inter.

```tsx
import { Fraunces } from "next/font/google";
const fraunces = Fraunces({
  variable: "--font-fraunces", subsets: ["latin"],
  weight: ["600", "700"], style: ["normal", "italic"],
});
```
`--font-display: var(--font-fraunces);` in `@theme inline`. The italic weight is used
specifically for the Location/category meta line on the listing detail page and the "No
reviews yet" line — a small editorial flourish (italic serif caption), used sparingly, not
on every meta line app-wide.

### C.2 Color usage — color-blocked bands

The boldest color usage of the 3: full-bleed **solid navy bands** (`bg-accent
text-accent-foreground`) behind page `<h1>`s on content-heavy pages (browse, bookings,
messages inbox — anywhere there's a plain page title today), with a thin **diagonal orange
stripe** accent (`clip-path`-cut `bg-primary` triangle) in one corner of the band — like a
magazine section-opener. This is the only one of the 3 concepts that puts a solid dark
color-block directly behind page chrome (not just cards), so it's the biggest visual swing
of the 3 — confirm dark-mode contrast: `--accent-foreground` already resolves to white-on-
navy (light) / near-black-on-light-steel-blue (dark), both already AA-checked in
design-system.md §1.2, so this is a direct reuse of an already-verified pairing, not a new
contrast risk.

### C.3 Signature shape language — the ticket notch

Every card/panel/button has one corner (bottom-right, consistently, app-wide) cut with a
small **concave diagonal notch** (like a torn-off ticket stub corner), via `clip-path`:

```css
.notch {
  clip-path: polygon(
    0 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%
  );
}
.notch-sm {
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%);
}
```
This differs from Concept A's chamfer in two deliberate ways: (1) only **one** corner is
cut, not two — asymmetric, not symmetric, which is what makes it read as "torn stub" rather
than "stamped plate"; (2) applied consistently to the *same* corner everywhere (bottom-
right) rather than varying, so a user's eye learns "that's where the notch always is,"
reinforcing brand recognition. Buttons use `notch-sm`; cards/panels use `notch`.

Secondary graphic device: an oversized, very-low-opacity category icon (`text-accent/5`,
`h-32 w-32` or larger) bleeding off the edge of section backgrounds (e.g. behind the
Description heading on the listing detail page, behind the auth card) — a large, mostly-
invisible watermark-style icon, purely decorative, zero layout impact (`absolute
pointer-events-none`), that gives pages a sense of "this is specifically a tools site" even
in the whitespace.

### C.4 No-photo placeholder

Solid `bg-accent` (navy) tile with the category icon in `text-primary` (orange-on-navy,
the boldest two-color combination of the 3 placeholder treatments) at large scale, plus the
category label in small-caps Inter beneath it in `text-primary-foreground/70` — essentially
a navy "trading card back," consistent with the editorial/graphic identity. This is the
most saturated/opaque of the 3 no-photo treatments (Concept A is neutral+texture, Concept B
is a soft gradient duotone, Concept C is a flat bold two-color block) — deliberately so,
since "bold graphic" is this concept's whole thesis.

### C.5 Elevation & motion — the "invert"

The signature interaction: hovering a notched card/button doesn't lift or shadow — it
**inverts its own color block**. A card with a `bg-surface` shell and `text-foreground`
title flips, on hover, to `bg-accent text-accent-foreground` (its border/shell background
itself changes, not just an overlay), `transition-colors duration-200`. This is the boldest,
most "poster-interaction" motion system of the 3 — cheap to implement (it's a background/
text color transition, same cost as any other `hover:bg-*`), but visually the loudest.
Buttons use the same invert logic in reverse (primary buttons start solid-filled and
*lighten* rather than invert, since they're already the "loud" state at rest — only
*neutral-shelled* elements like cards and secondary buttons get the full color invert).

- Card hover: `transition-colors duration-200 hover:bg-accent [&_*]:transition-colors
  [&_*]:duration-200 hover:[&_.card-title]:text-accent-foreground hover:[&_.card-meta]:text-accent-foreground/70`
  (practically: give the title/meta text elements their own class hooks so their color can
  be targeted in the invert — e.g. `card-title`/`card-meta` utility class names, or simpler,
  use CSS custom properties the children read, whichever the implementing engineer finds
  cleaner; the *effect* — whole card inverts including its text colors — is the spec, the
  exact selector mechanism is an implementation detail).
- Button hover (primary): `hover:brightness-110`, `duration-150` (loud→louder, not inverted).
- Button hover (secondary/outline, which starts neutral): full invert,
  `hover:bg-accent hover:text-accent-foreground hover:border-accent`, `duration-150`.
- Press/active: `active:scale-[0.98]`, `duration-75`, on every clickable element.

### C.6 Component kit

- **Primary button**: `notch-sm inline-flex h-10 items-center justify-center bg-primary
  px-6 font-display text-sm font-bold text-primary-foreground transition-all duration-150
  hover:brightness-110 active:scale-[0.98]`
- **Secondary/outline button**: `notch-sm inline-flex h-10 items-center justify-center
  border-2 border-accent px-6 text-sm font-bold text-accent transition-colors duration-150
  hover:bg-accent hover:text-accent-foreground active:scale-[0.98]`
- **Inputs**: `rounded-lg border border-line bg-transparent px-3 py-2 text-sm
  focus-visible:border-primary` — **unchanged from today's baseline, deliberately** — this
  concept's drama lives in cards/headers/typography, and keeping form inputs plain/familiar
  is a legibility safety valve (notched or inverting form fields would actively hurt
  usability on a page full of them, e.g. the listing-create form).
- **Card shell**: `notch border border-line bg-surface transition-colors duration-200
  hover:bg-accent` (text-color invert on hover per §C.5).
- **Status pill**: `notch-sm inline-flex items-center px-2.5 py-0.5 text-xs font-bold` +
  semantic token pair, shape-updated but hue unchanged.
- **Color-block section header**: `bg-accent text-accent-foreground px-6 py-8` wrapper
  containing the `<h1>` (`font-display`) + a small `absolute right-0 top-0 h-full w-16
  bg-primary [clip-path:polygon(100%_0,0_0,100%_100%)]` diagonal stripe in the corner.

### C.7 Page applications

**Browse (`/listings`)**: `<h1>` "Browse listings" sits inside the §C.6 color-block header
band (full-bleed within the page's `max-w-5xl` container, `notch` on its own bottom-right
corner too, for consistency). Filter bar: plain `rounded-lg border border-line bg-surface
p-4` — **intentionally the least graphically loud surface on the page** (per the inputs
rule in §C.6, filters need to stay scannable/usable, this concept's boldness goes into
headers and cards, not into functional controls). List/Map toggle: unchanged shape from
today. Cards: `notch` shell, `aspect-[4/3]` photo, price shown **large** below the image in
`font-display text-3xl font-bold text-foreground` with `/day` in small Inter beside it
(the single biggest price treatment of the 3 concepts — "the price is the headline").
Hover inverts the whole card per §C.5. No-photo state: solid navy tile per §C.4.

**Listing detail**: Big serif price numeral (`font-display text-5xl font-bold`) directly
under the title, no block/band around it (unlike Concept A's full color band) — just
oversized serif numerals doing the work. Location/category meta line rendered in
**italic** Fraunces (`font-display italic text-sm text-zinc-500`) — the one sanctioned
italic-serif meta line per §C.1. Description section gets the oversized low-opacity
watermark category icon bleeding off its top-right corner (§C.3). Owner card and map card:
`notch border border-line`, inverting on hover like every other card. "Message owner" =
outline button kit (full invert on hover); `RequestToRentForm` submit = primary kit.

**Auth**: Card is `notch border border-line bg-surface p-8` sitting on a `bg-surface-muted`
page with one large low-opacity wrench watermark bleeding off a bottom corner (§C.3,
purely decorative, `aria-hidden`). `<h1>` in `font-display font-bold`. **Card itself does
not invert on hover** (it's not a clickable unit — the invert interaction is reserved for
genuinely clickable cards/rows; this is called out once here as the governing rule: only
`<a>`/`<button>`-wrapped card shells get the hover-invert, static content panels never do).

**Listing create/edit**: Same static (non-inverting) card shell as auth. Dropzone:
`rounded-lg border-2 border-dashed border-line hover:border-primary` — plain, per the same
"keep functional controls legible" principle as the filter bar.

**Bookings**: Page `<h1>`s ("My bookings," etc.) get the §C.6 color-block band treatment,
same as browse. `BookingListingRow` = `notch border border-line`, inverts on hover (it's a
clickable row). `StatusBadge` = `notch-sm` pill, semantic hues unchanged. Approved-booking
callout: solid `bg-success text-white` (not the soft `bg-success-bg` tint) with a small
`notch-sm` cut — the boldest/most saturated version of this callout across the 3 concepts,
consistent with this concept's "solid blocks, not soft tints" color philosophy.
`ApproveDeclineButtons`: Approve = primary kit; Decline = `notch-sm border-2 border-danger
text-danger hover:bg-danger hover:text-white` (full invert, matching the outline-button
pattern).

**Messages/chat**: Inbox rows = `notch border border-line`, invert-on-hover (clickable).
Unread badge: `notch-sm` instead of `rounded-full`, same shape language as every other
badge. Thread view: message-list container stays a plain `rounded-2xl border border-line`
(explicitly **not** notched — a scrolling message container is a utility surface, not a
card, and a notch cut into a tall scrolling panel would look like a stray artifact rather
than a design choice; this is this concept's one explicit "notch doesn't apply here" call,
stated so the implementer doesn't over-apply the motif reflexively). Chat bubbles stay
`rounded-2xl` (same universal-convention exception as Concepts A/B). Composer input: plain
per §C.6. Send button: primary kit. Header toast: `notch border border-line bg-surface
shadow-md` — static, does not invert (transient element, not a persistent clickable card in
the "browse this content" sense, though it is itself a link — acceptable inconsistency
flagged here rather than silently decided either way: **implementer's call** whether the
toast should invert-on-hover like other clickable notched surfaces or stay static like this
page's auth card; either is defensible, not a blocking ambiguity).

**Profile**: Same static card shell as auth/listing-form.

**Header/nav extension**: Wordmark in `font-display font-bold` (serif wordmark — the
boldest single brand-identity swing of the 3 concepts, since neither A nor B touch the
header's font). Active nav-link (new): a small `bg-primary` square-ish tag with a
`notch-sm` cut sitting just above the current link, `absolute -top-3`. The header itself
keeps its existing translucent/blur treatment unchanged — the color-blocked band language
is reserved for in-page `<h1>` zones, not re-applied to the header chrome itself (the header
is global chrome that needs to stay unobtrusive across every page, including this
concept's own color-blocked ones — a navy header sitting right above a navy color-block
`<h1>` band would visually merge into one shape and lose the header's own edges).

---

## Comparison summary

| | A — Job-Site Grain | B — Signal | C — Field Notes |
|---|---|---|---|
| Display font | Oswald (condensed, uppercase, industrial) | Space Grotesk (geometric, tight tracking) | Fraunces (dramatic serif, some italic) |
| Shape signature | Symmetric 2-corner chamfer ("stamped plate") | Large soft radius + breaking-the-edge circular medallion | Single-corner diagonal "ticket notch" |
| Color move | Solid orange bands behind price/headers | Gradient-mesh bands + glass surfaces + duotone placeholders | Solid navy bands behind page titles + diagonal orange stripe |
| No-photo placeholder | Pegboard-dot texture + muted icon | Full orange→navy duotone wash | Solid navy tile, orange icon, boldest/flattest |
| Hover language | Tilt + hard offset "stamped" shadow, snappy | Scale-up + soft dual-layer shadow, slow/fluid | Full color invert (bg+text swap), medium-snappy |
| Price treatment | Solid color-block band | Soft gradient band, Space Grotesk numeral | Oversized serif numeral, no block |
| Boldest single move | Chamfered everything (one exception: circles) | Overlapping medallion breaking card edges | Color-blocked page headers + card hover-invert |
| Where it stays conservative | Avatars, chat bubbles | Status pill shape, chat bubbles | Form inputs, filter bar, chat bubbles/container |
| Overall character | Warm, tactile, "well-made toolbox" | Airy, confident, app-like/premium marketplace | Graphic, editorial, highest-contrast/boldest |

## Assumptions made (not asked of stakeholder)

- Exact Google Font availability/weight subsets (Oswald/Space Grotesk/Fraunces) assumed
  loadable via `next/font/google` exactly like Inter today — standard, zero-runtime-cost,
  no stakeholder input needed since this was an explicit non-goal to ask about per the
  design system's own font-selection precedent (design-system.md §2.1 made the same kind of
  call unprompted).
- `lucide-react` icon names in §0.2 may need minor substitution at implementation time;
  not a blocking design decision.
- Each concept's "page application" sections describe every page listed in §0.1 but at
  varying depth — pages whose current treatment is already simple (Profile, Listing
  create/edit) are described by reference to the auth-card pattern rather than re-specified
  from scratch, since they already share that shell today (confirmed in design-system.md
  §5) and introducing a divergent pattern there wasn't asked for.
- Dark-mode behavior is assumed to keep working automatically via the existing token system
  (every color reference above is a `--primary`/`--accent`/`--surface`/etc. token, which
  already flips correctly under `prefers-color-scheme: dark` per design-system.md §1.2) —
  no concept introduces a color that bypasses the token system, so no separate dark-mode
  pass is specified.
- Where a concept's spec says "implementer's call" (Concept C's toast hover, exact
  chamfer-corner inset values, etc.), that's flagged explicitly rather than silently
  decided, per instruction to note assumptions rather than ask — these are genuinely minor
  enough not to need stakeholder input.
