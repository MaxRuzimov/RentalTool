import { useCallback, useState, type ComponentProps } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Avatar from "@/components/Avatar";
import Card from "@/components/Card";
import FormField from "@/components/FormField";
import LoggedOutGate from "@/components/LoggedOutGate";
import PrimaryButton from "@/components/PrimaryButton";
import TitleBand from "@/components/TitleBand";
import { Fonts, Radius, Spacing, Type, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useUnreadMessages } from "@/lib/messages/UnreadMessagesProvider";
import { supabase } from "@/lib/supabase/client";

/**
 * Profile (spec §5.5) — direct port of M2 §4: always-editable form (no
 * view/edit toggle), same fields/copy as apps/web/src/app/profile/
 * ProfileForm.tsx. Log out sits at the bottom (no persistent header nav on
 * mobile to hold it).
 *
 * M22 (Concept B §B.7 "Profile"): card-shelled sections — an identity card
 * with the ringed avatar, the details form, and a shortcuts card (List a
 * tool / My listings / Messages) standing in for web's header nav links.
 * The save logic is unchanged.
 */
export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { user, loading: authLoading } = useAuth();
  const { totalUnread } = useUnreadMessages();

  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [savedName, setSavedName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user) {
        setLoading(false);
        return;
      }
      let mounted = true;
      supabase
        .from("profiles")
        .select("full_name, avatar_url, phone, city")
        .eq("id", user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (!mounted) return;
          setFullName(data?.full_name ?? "");
          setSavedName(data?.full_name ?? "");
          setAvatarUrl(data?.avatar_url ?? "");
          setPhone(data?.phone ?? "");
          setCity(data?.city ?? "");
          setLoading(false);
        });
      return () => {
        mounted = false;
      };
    }, [user]),
  );

  async function handleSave() {
    if (!user) return;
    setSaving(true);
    setError(null);
    setSaved(false);

    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        full_name: fullName.trim() || null,
        avatar_url: avatarUrl.trim() || null,
        phone: phone.trim() || null,
        city: city.trim() || null,
      })
      .eq("id", user.id);

    setSaving(false);

    if (updateError) {
      console.error(updateError);
      setError("Could not save changes. Please try again.");
      return;
    }

    setSavedName(fullName.trim());
    setSaved(true);
  }

  async function handleLogOut() {
    await supabase.auth.signOut();
    router.replace("/(tabs)/browse");
  }

  if (authLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    return <LoggedOutGate message="Log in to view your profile." />;
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + Spacing.md }]}
        keyboardShouldPersistTaps="handled"
      >
        <TitleBand title="Your profile" />

        <Card style={styles.identity}>
          <Avatar url={avatarUrl.trim() || null} name={savedName || user.email} size={64} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[Type.h3, { color: colors.foreground }]} numberOfLines={1}>
              {savedName || "Your account"}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 14 }} numberOfLines={1}>
              Signed in as {user.email}
            </Text>
          </View>
        </Card>

        <Card style={styles.section}>
          <Text accessibilityRole="header" style={[Type.h2, { color: colors.foreground }]}>
            Your details
          </Text>
          <FormField label="Full name" value={fullName} onChangeText={setFullName} placeholder="Your full name" />
          <FormField
            label="Avatar URL"
            value={avatarUrl}
            onChangeText={setAvatarUrl}
            placeholder="https://…"
            autoCapitalize="none"
            keyboardType="url"
          />
          <FormField
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            placeholder="(647) 555-0100"
            keyboardType="phone-pad"
            helperText="Only visible to you for now."
          />
          <FormField label="City" value={city} onChangeText={setCity} placeholder="e.g. Toronto" />

          {error && <Text style={{ color: colors.error, fontSize: 14 }}>{error}</Text>}
          {saved && !error && <Text style={{ color: colors.success, fontSize: 14 }}>Profile updated.</Text>}

          <PrimaryButton
            title={saving ? "Saving…" : "Save changes"}
            onPress={handleSave}
            disabled={saving}
            loading={saving}
          />
        </Card>

        <Card style={[styles.section, { gap: 0, paddingVertical: Spacing.sm }]}>
          <ShortcutRow icon="plus-circle-outline" label="List a tool" onPress={() => router.push("/listings/new")} />
          <ShortcutRow icon="toolbox-outline" label="My listings" onPress={() => router.navigate("/my-listings")} />
          <ShortcutRow
            icon="message-text-outline"
            label="Messages"
            badge={totalUnread}
            onPress={() => router.navigate("/messages")}
            last
          />
        </Card>

        <PrimaryButton title="Log out" variant="dangerOutline" onPress={handleLogOut} />
        <PrimaryButton
          title="Delete account"
          variant="dangerOutline"
          onPress={() => router.push("/account/delete")}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ShortcutRow({
  icon,
  label,
  badge = 0,
  onPress,
  last,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  label: string;
  badge?: number;
  onPress: () => void;
  last?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${badge} unread` : label}
      style={({ pressed }) => [
        styles.shortcut,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && { backgroundColor: withAlpha(colors.primary, 0.05) },
      ]}
    >
      <View style={[styles.shortcutIcon, { backgroundColor: withAlpha(colors.primary, 0.1) }]}>
        <MaterialCommunityIcons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "500", flex: 1 }}>{label}</Text>
      {badge > 0 && (
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Text style={{ color: colors.primaryForeground, fontSize: 11, fontFamily: Fonts.display }}>
            {badge > 99 ? "99+" : badge}
          </Text>
        </View>
      )}
      <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl * 2, gap: Spacing.lg },
  identity: { flexDirection: "row", alignItems: "center", gap: Spacing.lg, padding: Spacing.lg + 4 },
  section: { gap: Spacing.lg, padding: Spacing.lg + 4 },
  shortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderRadius: Radius.inner,
  },
  shortcutIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
});
