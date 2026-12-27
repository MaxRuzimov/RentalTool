import { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Fonts, Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

export type SelectOption = { value: string; label: string };

/**
 * RN equivalent of a native `<select>` (spec §6.2) — a tappable field
 * showing the current selection (or a placeholder), opening a bottom sheet
 * list on tap. Not @react-native-picker/picker (inconsistent iOS/Android
 * rendering) and not a platform ActionSheet (two idioms to keep aligned) —
 * see spec §6.2 for the full rationale. No search/type-ahead, no
 * multi-select — unnecessary at this app's option-count scale.
 *
 * `allowEmpty` (default true) prepends the placeholder as a selectable
 * "clear" row — used by the browse filter's "All categories". The listing
 * form passes `false`, matching web's disabled "Select a category" option.
 */
export default function SelectField({
  label,
  value,
  options,
  placeholder,
  onChange,
  allowEmpty = true,
}: {
  label: string;
  value: string | undefined;
  options: SelectOption[];
  placeholder: string;
  onChange: (value: string | undefined) => void;
  allowEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const colors = useThemeColors();

  const selected = options.find((o) => o.value === value);
  const rows = allowEmpty ? [{ value: "", label: placeholder }, ...options] : options;

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: colors.foreground }]}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected ? selected.label : placeholder}`}
        style={[styles.field, { borderColor: colors.border, backgroundColor: withAlpha(colors.surface, 0.6) }]}
      >
        <Text style={{ color: selected ? colors.foreground : colors.muted, fontSize: 14, flex: 1 }} numberOfLines={1}>
          {selected ? selected.label : placeholder}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <View />
        </Pressable>
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>{label}</Text>
          <FlatList
            data={rows}
            keyExtractor={(item) => item.value || "__all__"}
            renderItem={({ item }) => {
              const isSelected = item.value === (value ?? "");
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => [
                    styles.option,
                    (isSelected || pressed) && { backgroundColor: withAlpha(colors.primary, 0.08) },
                  ]}
                  onPress={() => {
                    onChange(item.value || undefined);
                    setOpen(false);
                  }}
                >
                  <Text
                    style={{
                      color: isSelected ? colors.primary : colors.foreground,
                      fontWeight: isSelected ? "600" : "400",
                      fontSize: 15,
                      flex: 1,
                    }}
                  >
                    {item.label}
                  </Text>
                  {isSelected ? <MaterialCommunityIcons name="check" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.xs },
  label: { fontSize: 14, fontWeight: "500" },
  field: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm + 3,
    gap: Spacing.sm,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    maxHeight: "65%",
    borderTopLeftRadius: Radius.shell,
    borderTopRightRadius: Radius.shell,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: Spacing.md },
  sheetTitle: {
    fontFamily: Fonts.display,
    fontSize: 18,
    letterSpacing: -0.4,
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: Spacing.md,
    borderRadius: Radius.inner,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
});
