import type { ComponentProps } from "react";
import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

export type CategoryIconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

/**
 * Category -> icon map, mobile port of apps/web/src/lib/listings/
 * categoryIcons.ts (site-wide-redesign-concepts.md §0.2). Web uses
 * lucide-react, which has no RN build without also adding react-native-svg;
 * MaterialCommunityIcons (via @expo/vector-icons, Expo's standard bundled
 * icon-font package) has a close visual equivalent for every category and
 * works on iOS, Android, and react-native-web with zero native config.
 * Keys match `LISTING_CATEGORIES` in `@/lib/listings/categories`.
 */
export const CATEGORY_ICON: Record<string, CategoryIconName> = {
  power_tools: "screwdriver",
  hand_tools: "hammer",
  ladders_access: "ladder",
  lawn_garden: "sprout",
  cleaning_pressure_washers: "spray",
  generators_power: "flash",
  automotive: "car",
  construction_heavy_equipment: "excavator",
  painting: "format-paint",
  plumbing: "pipe-wrench",
  electrical: "power-plug",
  moving_hauling: "truck",
  party_event: "party-popper",
  other: "package-variant",
};

export function categoryIcon(category: string | null | undefined): CategoryIconName {
  return (category && CATEGORY_ICON[category]) || "tools";
}
