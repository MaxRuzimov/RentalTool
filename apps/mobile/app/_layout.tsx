import { useEffect } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View, useColorScheme } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SpaceGrotesk_500Medium } from "@expo-google-fonts/space-grotesk/500Medium";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { AuthProvider, useAuth } from "@/lib/auth/AuthProvider";
import { UnreadMessagesProvider } from "@/lib/messages/UnreadMessagesProvider";
import { Colors, Fonts } from "@/constants/theme";

// Keep the native splash up until the display font has loaded, so the first
// rendered frame already uses Space Grotesk (no flash of system-font titles).
SplashScreen.preventAutoHideAsync().catch(() => {
  // Already hidden (e.g. fast refresh) — nothing to do.
});

/**
 * Session bootstrap (spec §3.3): while `getSession()` is resolving from
 * AsyncStorage, render a minimal centered `ActivityIndicator` over the root
 * layout instead of the tab bar / gate screens — the one loading state this
 * spec introduces with no web-page analog.
 */
function RootNavigator() {
  const { loading } = useAuth();
  const scheme = useColorScheme();
  const colors = scheme === "dark" ? Colors.dark : Colors.light;

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const formHeader = {
    headerShown: true,
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.primary,
    headerTitleStyle: { fontFamily: Fonts.display, color: colors.foreground },
    headerShadowVisible: false,
  } as const;

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" />
        {/* Auth screens draw their own full-bleed gradient-mesh background
            and their own Cancel control, so the native header is hidden. */}
        <Stack.Screen name="login" options={{ presentation: "modal" }} />
        <Stack.Screen name="signup" options={{ presentation: "modal" }} />
        <Stack.Screen name="review/[bookingId]" options={{ ...formHeader, presentation: "modal", title: "" }} />
        {/* Title lives in the form card's own Space Grotesk heading. */}
        <Stack.Screen name="listings/new" options={{ ...formHeader, title: "" }} />
        <Stack.Screen name="listings/[id]/edit" options={{ ...formHeader, title: "" }} />
        <Stack.Screen name="conversation/[id]" options={{ ...formHeader, title: "" }} />
        <Stack.Screen name="account/delete" options={{ ...formHeader, presentation: "modal", title: "" }} />
        <Stack.Screen name="auth/callback" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
    // Preload the icon font too so tab-bar/category icons don't pop in.
    ...MaterialCommunityIcons.font,
  });
  const ready = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (fontError) console.error("Font loading failed; falling back to system fonts", fontError);
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready, fontError]);

  // Gate the whole tree on fonts (a font *error* still renders — titles fall
  // back to the system font rather than the app hanging on the splash).
  if (!ready) return null;

  return (
    <AuthProvider>
      <UnreadMessagesProvider>
        <RootNavigator />
      </UnreadMessagesProvider>
    </AuthProvider>
  );
}
