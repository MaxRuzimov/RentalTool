import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import PrimaryButton from "@/components/PrimaryButton";
import { Spacing } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { approveBooking, declineBooking } from "@/lib/bookings/actions";

/**
 * Approve/Decline actions on a pending row (spec §5.4.1) — no confirmation
 * dialog on either (both easily correctable). The inline error surfaces a
 * checkpoint-2 overlap conflict directly under the row. Concept B §B.7:
 * Approve = primary kit, Decline = danger-outline pill.
 */
export default function ApproveDeclineButtons({ bookingId, onDone }: { bookingId: string; onDone: () => void }) {
  const colors = useThemeColors();
  const [pending, setPending] = useState<"approve" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "approve" | "decline") {
    setPending(kind);
    setError(null);
    const result = kind === "approve" ? await approveBooking(bookingId) : await declineBooking(bookingId);
    setPending(null);
    if (result.status === "error") {
      setError(result.message);
      return;
    }
    onDone();
  }

  return (
    <View style={{ gap: Spacing.sm, alignItems: "flex-end" }}>
      <View style={styles.row}>
        <PrimaryButton
          size="sm"
          title={pending === "approve" ? "Approving…" : "Approve"}
          onPress={() => run("approve")}
          disabled={pending !== null}
        />
        <PrimaryButton
          size="sm"
          variant="dangerOutline"
          title={pending === "decline" ? "Declining…" : "Decline"}
          onPress={() => run("decline")}
          disabled={pending !== null}
        />
      </View>
      {error && <Text style={{ color: colors.error, fontSize: 12, textAlign: "right" }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: Spacing.sm },
});
