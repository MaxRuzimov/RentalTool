import { useState, type ReactNode } from "react";
import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { Radius, Spacing, withAlpha } from "@/constants/theme";
import { useThemeColors } from "@/hooks/use-theme-colors";

/**
 * Shared labeled text input (Login/Signup/Profile/listing form/composer).
 * Concept B §B.6 input kit: `rounded-2xl border border-line bg-surface/60
 * px-4 py-2.5`, border switching to `primary` (+ a soft primary/20 ring) on
 * focus — RN has no `:focus-visible`, so focus is tracked in state.
 *
 * `labelRight` renders inline with the label (e.g. "Forgot password?");
 * `prefix` renders inside the field before the input (e.g. "$");
 * `showCount` renders a live `n/maxLength` counter under the field.
 */
export default function FormField({
  label,
  labelRight,
  helperText,
  helperIsError,
  prefix,
  showCount,
  onFocus,
  onBlur,
  style,
  ...inputProps
}: TextInputProps & {
  label?: string;
  labelRight?: ReactNode;
  helperText?: string;
  helperIsError?: boolean;
  prefix?: string;
  showCount?: boolean;
}) {
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  const length = typeof inputProps.value === "string" ? inputProps.value.length : 0;

  return (
    <View style={styles.wrapper}>
      {label || labelRight ? (
        <View style={styles.labelRow}>
          {label ? <Text style={[styles.label, { color: colors.foreground }]}>{label}</Text> : <View />}
          {labelRight}
        </View>
      ) : null}
      <View
        style={[
          styles.field,
          {
            borderColor: focused ? colors.primary : colors.border,
            backgroundColor: withAlpha(colors.surface, 0.6),
            boxShadow: focused ? `0px 0px 0px 3px ${withAlpha(colors.primary, 0.2)}` : undefined,
          },
        ]}
      >
        {prefix ? <Text style={{ color: colors.muted, fontSize: 14, marginRight: 6 }}>{prefix}</Text> : null}
        <TextInput
          accessibilityLabel={inputProps.accessibilityLabel ?? label}
          placeholderTextColor={colors.muted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            { color: colors.foreground },
            inputProps.multiline && styles.multiline,
            style,
          ]}
          {...inputProps}
        />
      </View>
      {helperText || (showCount && inputProps.maxLength) ? (
        <View style={styles.helperRow}>
          <Text style={[styles.helper, { color: helperIsError ? colors.error : colors.muted, flex: 1 }]}>
            {helperText ?? ""}
          </Text>
          {showCount && inputProps.maxLength ? (
            <Text style={[styles.helper, { color: colors.muted }]}>
              {length}/{inputProps.maxLength}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.xs },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { fontSize: 14, fontWeight: "500" },
  field: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.lg,
  },
  input: {
    flex: 1,
    paddingVertical: Spacing.sm + 3,
    fontSize: 14,
  },
  multiline: {
    minHeight: 110,
    textAlignVertical: "top",
    paddingTop: Spacing.sm + 3,
  },
  helperRow: { flexDirection: "row", gap: Spacing.sm },
  helper: { fontSize: 12 },
});
