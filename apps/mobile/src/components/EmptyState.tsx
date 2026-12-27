import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Card from "@/components/Card";
import { Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import type { CategoryIconName } from "@/lib/listings/categoryIcons";

/**
 * Port of apps/web/src/components/ui/EmptyState.tsx: a muted rounded-28
 * shell with an icon-in-a-ringed-disc visual anchor above the copy.
 */
export default function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: CategoryIconName;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  const colors = useThemeColors();

  return (
    <Card variant="muted" style={styles.shell}>
      <View style={[styles.iconDisc, { backgroundColor: colors.surface, borderColor: colors.background }]}>
        <MaterialCommunityIcons name={icon} size={24} color={colors.muted} />
      </View>
      <View style={{ gap: 4, alignItems: "center" }}>
        <Text style={{ color: colors.foreground, fontSize: 16, textAlign: "center" }}>{title}</Text>
        {description ? (
          <Text style={{ color: colors.muted, fontSize: 14, textAlign: "center" }}>{description}</Text>
        ) : null}
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  shell: {
    alignItems: "center",
    gap: Spacing.lg,
    paddingVertical: Spacing.xxl + Spacing.lg,
    paddingHorizontal: Spacing.xl,
  },
  iconDisc: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
