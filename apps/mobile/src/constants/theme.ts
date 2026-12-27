import type { TextStyle, ViewStyle } from "react-native";

/**
 * Shared design tokens (spec docs/design/m8-mobile-spec.md §7), translated
 * from `apps/web/src/app/globals.css`'s Tailwind tokens into plain RN
 * `StyleSheet` values. Dark mode is driven by `useColorScheme()` (OS setting
 * only, no manual toggle — spec §7.1), same as web's
 * `prefers-color-scheme`-only approach.
 *
 * M22: extended with Concept B "Signal" tokens
 * (docs/design/site-wide-redesign-concepts.md §Concept B). Every new color
 * value below is copied verbatim from apps/web/src/app/globals.css — none
 * are invented for mobile, so the two apps read as the same product.
 */
export type ThemeColors = {
  background: string;
  foreground: string;
  /** Web's `--line`. */
  border: string;
  /** Web's `--line-strong`. */
  borderStrong: string;
  muted: string;
  error: string;
  success: string;
  successBg: string;
  successForeground: string;
  dangerBg: string;
  cardBackground: string;

  primary: string;
  primaryHover: string;
  primaryActive: string;
  primaryForeground: string;
  accent: string;
  accentHover: string;
  accentForeground: string;
  surface: string;
  surfaceMuted: string;
};

export const Colors: { light: ThemeColors; dark: ThemeColors } = {
  light: {
    background: "#ffffff",
    foreground: "#171717",
    border: "rgba(0,0,0,0.08)",
    borderStrong: "rgba(0,0,0,0.15)",
    muted: "#71717a",
    error: "#dc2626",
    success: "#16a34a",
    successBg: "#dcfce7",
    successForeground: "#14532d",
    dangerBg: "#fee2e2",
    cardBackground: "#ffffff",

    primary: "#c2410c",
    primaryHover: "#9a3412",
    primaryActive: "#7c2d12",
    primaryForeground: "#ffffff",
    accent: "#1e3a5f",
    accentHover: "#16293f",
    accentForeground: "#ffffff",
    surface: "#ffffff",
    surfaceMuted: "#fafafa",
  },
  dark: {
    background: "#0a0a0a",
    foreground: "#ededed",
    border: "rgba(255,255,255,0.145)",
    borderStrong: "rgba(255,255,255,0.22)",
    muted: "#a1a1aa",
    error: "#dc2626",
    success: "#16a34a",
    successBg: "rgba(22,163,74,0.20)",
    successForeground: "#bbf7d0",
    dangerBg: "rgba(220,38,38,0.20)",
    cardBackground: "#0a0a0a",

    primary: "#f97316",
    primaryHover: "#fb923c",
    primaryActive: "#ea580c",
    primaryForeground: "#171717",
    accent: "#93b4d6",
    accentHover: "#b7cfe6",
    accentForeground: "#0a0a0a",
    surface: "#161616",
    surfaceMuted: "#09090b",
  },
};

/**
 * `#rrggbb` + alpha -> `rgba(...)`. The RN equivalent of Tailwind's
 * `bg-primary/15`-style opacity modifiers, used for gradient stops and glass
 * surfaces. Only accepts 6-digit hex (every token above that's ever passed
 * here is one); anything else is returned unchanged.
 */
export function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const n = parseInt(match[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Concept B §B.3/§B.6: card/panel shells go large-radius (web's
 * `rounded-[1.75rem]` = 28px at a 16px root), inputs/inner bands/thumbnails
 * use `rounded-2xl` (16px), and the medallion/buttons are full circles/pills.
 */
export const Radius = {
  shell: 28,
  inner: 16,
  input: 16,
  thumb: 16,
  pill: 9999,
} as const;

/**
 * Concept B §B.1: Space Grotesk for screen titles, prices, and the medallion
 * numeral ONLY — never body copy, form values, or chat bubbles (those stay on
 * the platform system font, mobile's equivalent of web's Inter body face).
 * Family names match the keys passed to `useFonts()` in app/_layout.tsx.
 * Don't combine these with `fontWeight` — each family file already IS the
 * weight, and Android falls back to the system font if a weight is also set.
 */
export const Fonts = {
  display: "SpaceGrotesk_700Bold",
  displayMedium: "SpaceGrotesk_500Medium",
} as const;

export const Type: Record<"h1" | "h2" | "h3" | "price", TextStyle> = {
  // `tracking-tight` (-0.025em) at each size.
  h1: { fontFamily: Fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.7 },
  h2: { fontFamily: Fonts.display, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
  h3: { fontFamily: Fonts.display, fontSize: 17, lineHeight: 22, letterSpacing: -0.4 },
  price: { fontFamily: Fonts.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.6 },
};

/**
 * Concept B §B.5's two-layer "ambient + contact" shadow, ported exactly via
 * RN's CSS-style `boxShadow` (supported on iOS + Android under the New
 * Architecture, which Expo SDK 57 always runs, and by react-native-web).
 * Preferred over the legacy shadowColor/shadowOffset/elevation props because
 * those can only express ONE shadow layer, and Android `elevation` ignores
 * color/opacity entirely — `boxShadow` renders the same soft layered shadow
 * on both platforms, matching web's value character-for-character.
 */
export const Shadows: Record<"card" | "raised" | "medallion" | "soft", ViewStyle> = {
  card: { boxShadow: "0px 1px 3px rgba(0,0,0,0.06), 0px 8px 24px -4px rgba(0,0,0,0.08)" },
  raised: { boxShadow: "0px 4px 8px rgba(0,0,0,0.08), 0px 16px 40px -8px rgba(0,0,0,0.16)" },
  // Tailwind's `shadow-md`.
  medallion: { boxShadow: "0px 4px 6px -1px rgba(0,0,0,0.10), 0px 2px 4px -2px rgba(0,0,0,0.10)" },
  // Tailwind's `shadow-sm`.
  soft: { boxShadow: "0px 1px 2px rgba(0,0,0,0.05)" },
};

// Status badge colors (spec §6.1) — light mode only per spec's table; dark
// mode follows the same tint pairing at reduced opacity, same spirit as
// web's `dark:bg-*-900/40` classes.
export const StatusColors: Record<string, { bg: string; bgDark: string; text: string; textDark: string; label: string }> = {
  pending: { bg: "#fef3c7", bgDark: "rgba(180,83,9,0.25)", text: "#92400e", textDark: "#fcd34d", label: "Pending" },
  approved: { bg: "#dcfce7", bgDark: "rgba(21,128,61,0.25)", text: "#166534", textDark: "#86efac", label: "Approved" },
  declined: { bg: "#fee2e2", bgDark: "rgba(185,28,28,0.25)", text: "#991b1b", textDark: "#fca5a5", label: "Declined" },
  cancelled: { bg: "#f4f4f5", bgDark: "#27272a", text: "#52525b", textDark: "#a1a1aa", label: "Cancelled" },
};

// Star colors (spec §6.3).
export const StarColors = {
  filled: "#f59e0b",
  emptyLight: "#d4d4d8",
  emptyDark: "#52525b",
};
