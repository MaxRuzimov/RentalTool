import { Stack } from "expo-router";
import { Fonts } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Browse tab's stack (spec §2.2): listing list at the root, listing detail
 * pushed on top with a native back button/gesture — the conventional
 * list -> detail pattern.
 */
export default function BrowseLayout() {
  const colors = useThemeColors();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primary,
        headerTitleStyle: { fontFamily: Fonts.display, color: colors.foreground },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: "" }} />
    </Stack>
  );
}
