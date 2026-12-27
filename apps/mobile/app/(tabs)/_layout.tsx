import { Tabs } from "expo-router";
import { Platform, Text, View, type ColorValue } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Medallion from "@/components/Medallion";
import { Fonts } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useUnreadMessages } from "@/lib/messages/UnreadMessagesProvider";
import type { CategoryIconName } from "@/lib/listings/categoryIcons";

/**
 * Bottom tab bar (spec §2.1, extended in M22) — five tabs: Browse,
 * Bookings, Messages, My listings, Profile. Each is its own nested stack
 * (Expo Router's standard `(tabs)` group behavior), so pushing a
 * detail/sub-screen from a tab keeps that tab's back-stack independent.
 *
 * M22 adds "Messages" (chat inbox, with a live total-unread badge — the
 * mobile counterpart of web's header Messages badge) and "My listings"
 * (create/edit/delete — the entry point that lets mobile users list tools,
 * not just rent them). Concept B: primary-orange active tint, and the unread
 * count rendered as a Medallion breaking out of the icon's corner with a
 * ring in the tab bar's own color so it reads as "cut out".
 */
function TabIcon({ name, color, size }: { name: CategoryIconName; color: ColorValue; size: number }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

function MessagesTabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
  const colors = useThemeColors();
  const { user } = useAuth();
  const { totalUnread } = useUnreadMessages();
  const label = totalUnread > 99 ? "99+" : String(totalUnread);

  return (
    <View>
      <TabIcon name={focused ? "message-text" : "message-text-outline"} color={color} size={size} />
      {user && totalUnread > 0 ? (
        <Medallion
          size={20}
          ring={2}
          ringColor={colors.background}
          position={{ top: -6, right: -12 }}
          style={{ paddingHorizontal: 4 }}
        >
          <Text style={{ color: colors.primaryForeground, fontSize: 10, fontFamily: Fonts.display }}>{label}</Text>
        </Medallion>
      ) : null}
    </View>
  );
}

export default function TabsLayout() {
  const colors = useThemeColors();
  const { user } = useAuth();
  const { totalUnread } = useUnreadMessages();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 10, lineHeight: 13, fontWeight: "600" },
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          // react-native-web only: the default 49px bar squeezes the label
          // box to 10px and clips descenders ("Bookings" -> "Bookinas").
          // Native keeps react-navigation's own safe-area-aware height.
          ...(Platform.OS === "web" ? { height: 56 } : null),
        },
      }}
    >
      <Tabs.Screen
        name="browse"
        options={{
          title: "Browse",
          tabBarIcon: ({ color, size }) => <TabIcon name="magnify" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: "Bookings",
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name={focused ? "calendar-check" : "calendar-check-outline"} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Messages",
          tabBarAccessibilityLabel:
            user && totalUnread > 0
              ? `Messages, ${totalUnread} unread message${totalUnread === 1 ? "" : "s"}`
              : "Messages",
          tabBarIcon: (props) => <MessagesTabIcon {...props} />,
        }}
      />
      <Tabs.Screen
        name="my-listings"
        options={{
          title: "My listings",
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name={focused ? "toolbox" : "toolbox-outline"} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name={focused ? "account-circle" : "account-circle-outline"} color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
