import {
  Drill,
  Hammer,
  WavesLadder,
  Sprout,
  SprayCan,
  Zap,
  Car,
  Construction,
  PaintRoller,
  Wrench,
  Cable,
  Truck,
  PartyPopper,
  Package,
  type LucideIcon,
} from "lucide-react";

/**
 * Category → icon map (site-wide-redesign-concepts.md §0.2), shared by every
 * concept wherever a category needs an icon (no-photo card placeholders,
 * detail-page meta row, filter bar). Keys match `LISTING_CATEGORIES` in
 * `@/lib/listings/categories`.
 *
 * `LadderIcon` from the original spec snippet doesn't exist in the
 * installed lucide-react (^1.39.0) — verified by introspecting the
 * package's exports. `WavesLadder` (a literal ladder glyph, used upstream
 * for pool ladders) is the nearest visual equivalent and is used here
 * instead; every other icon name in the spec matched exactly.
 */
export const CATEGORY_ICON: Record<string, LucideIcon> = {
  power_tools: Drill,
  hand_tools: Hammer,
  ladders_access: WavesLadder,
  lawn_garden: Sprout,
  cleaning_pressure_washers: SprayCan,
  generators_power: Zap,
  automotive: Car,
  construction_heavy_equipment: Construction,
  painting: PaintRoller,
  plumbing: Wrench,
  electrical: Cable,
  moving_hauling: Truck,
  party_event: PartyPopper,
  other: Package,
};

export function categoryIcon(category: string): LucideIcon {
  return CATEGORY_ICON[category] ?? Package;
}
