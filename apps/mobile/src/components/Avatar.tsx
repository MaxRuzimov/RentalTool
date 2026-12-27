import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Concept B §B.6 avatar: a circle with a `ring-2 ring-background` border so
 * it reads as sitting ON TOP of whatever is behind it (the same layered
 * depth language as the Medallion). Falls back to the name's initial on a
 * muted disc when there's no URL or the URL fails to load — same fallback
 * web's inbox uses.
 */
export default function Avatar({
  url,
  name,
  size = 40,
}: {
  url: string | null | undefined;
  name: string | null | undefined;
  size?: number;
}) {
  const colors = useThemeColors();
  // Keyed to the URL that failed, so editing the URL (Profile) retries.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = Boolean(url) && brokenUrl === url;
  const initial = (name ?? "").trim().charAt(0).toUpperCase() || "?";
  const ring = { borderWidth: 2, borderColor: colors.background, width: size, height: size, borderRadius: size / 2 };

  if (url && !broken) {
    return (
      <Image
        source={{ uri: url }}
        onError={() => setBrokenUrl(url)}
        style={[ring, { backgroundColor: colors.surfaceMuted }]}
        accessibilityIgnoresInvertColors
      />
    );
  }

  return (
    <View style={[ring, styles.fallback, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
      <Text style={{ color: colors.accent, fontSize: size * 0.38, fontWeight: "600" }}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: "center", justifyContent: "center" },
});
