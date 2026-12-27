import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Fonts, Radius, Shadows, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Concept B §B.6 button kit, shared app-wide.
 *
 * - `primary`: solid orange pill, Space Grotesk bold label (web's
 *   `rounded-full bg-primary font-display font-bold … active:scale-[0.97]`).
 * - `outline`: web's secondary kit — `rounded-full border border-line
 *   bg-surface/70`, regular-weight system-font label (e.g. "Message owner",
 *   "Continue with Google").
 * - `dangerOutline`: web's Decline kit — `border-danger/30 text-danger`.
 *
 * Pressed state mirrors web's `active:scale-[0.97]` + `hover:brightness-110`.
 */
export default function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  variant = "primary",
  size = "md",
  icon,
  accessibilityLabel,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: "primary" | "outline" | "dangerOutline";
  size?: "sm" | "md";
  icon?: ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  const isDisabled = disabled || loading;

  const palette =
    variant === "primary"
      ? { bg: colors.primary, pressedBg: colors.primaryHover, text: colors.primaryForeground, border: "transparent" }
      : variant === "outline"
        ? { bg: withAlpha(colors.surface, 0.7), pressedBg: colors.surface, text: colors.foreground, border: colors.border }
        : { bg: "transparent", pressedBg: colors.dangerBg, text: colors.error, border: withAlpha(colors.error, 0.3) };

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: Boolean(isDisabled), busy: Boolean(loading) }}
      style={({ pressed }) => [
        styles.button,
        size === "sm" ? styles.sm : styles.md,
        variant === "primary" && Shadows.soft,
        {
          backgroundColor: pressed ? palette.pressedBg : palette.bg,
          borderColor: palette.border,
          borderWidth: variant === "primary" ? 0 : 1,
          opacity: isDisabled ? 0.5 : 1,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.text} />
      ) : (
        <View style={styles.content}>
          {icon}
          <Text
            style={[
              variant === "primary" ? styles.primaryLabel : styles.label,
              { color: palette.text, fontSize: size === "sm" ? 13 : 14 },
            ]}
          >
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: Radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  md: { height: 46, paddingHorizontal: 24 },
  sm: { height: 36, paddingHorizontal: 16 },
  content: { flexDirection: "row", alignItems: "center", gap: 8 },
  primaryLabel: { fontFamily: Fonts.display, letterSpacing: -0.1 },
  label: { fontWeight: "500" },
});
