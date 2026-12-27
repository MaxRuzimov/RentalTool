import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import MeshBackground from "@/components/MeshBackground";
import { Radius, Spacing, Type } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * The gradient-mesh band web puts behind every top-level page `<h1>`
 * (bookings, messages, my-listings, browse — Concept B §B.2/§B.7): a
 * rounded-28 color block with the title in Space Grotesk, plus optional
 * subtitle and a right-hand action slot (e.g. "+ New listing").
 */
export default function TitleBand({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useThemeColors();

  return (
    <View style={styles.band}>
      <MeshBackground />
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={[Type.h1, { color: colors.foreground }]}>
            {title}
          </Text>
          {subtitle ? <Text style={{ color: colors.muted, fontSize: 14 }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    borderRadius: Radius.shell,
    overflow: "hidden",
    paddingHorizontal: Spacing.lg + 4,
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
});
