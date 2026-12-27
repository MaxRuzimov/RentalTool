import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { cancelBooking } from "@/lib/bookings/actions";
import { confirmDestructive } from "@/lib/confirm";

/**
 * "Cancel request" button (spec §5.4/§5.4.1, exact copy §11) — shared by
 * /bookings/mine and /bookings/owner-requests. Confirm step via
 * `confirmDestructive` (`Alert.alert()` on native — the RN equivalent of
 * web's `confirm()`, spec §8 — and `window.confirm()` on react-native-web,
 * where `Alert.alert` is a no-op).
 */
export default function CancelBookingButton({ bookingId, onDone }: { bookingId: string; onDone: () => void }) {
  const colors = useThemeColors();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePress() {
    const confirmed = await confirmDestructive({
      title: "Cancel this booking request?",
      message: "This cannot be undone.",
      confirmText: "Cancel request",
    });
    if (!confirmed) return;

    setPending(true);
    setError(null);
    const result = await cancelBooking(bookingId);
    setPending(false);

    if (result.status === "error") {
      setError(result.message);
      return;
    }
    onDone();
  }

  return (
    <>
      <Pressable onPress={pending ? undefined : handlePress} accessibilityRole="button" hitSlop={6} style={{ alignSelf: "flex-start" }}>
        <Text style={[styles.link, { color: colors.error, opacity: pending ? 0.5 : 1 }]}>
          {pending ? "Cancelling…" : "Cancel request"}
        </Text>
      </Pressable>
      {error && <Text style={{ color: colors.error, fontSize: 12 }}>{error}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 14, fontWeight: "600" },
});
