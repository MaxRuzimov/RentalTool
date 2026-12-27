import { Alert, Platform } from "react-native";

/**
 * Promise-returning destructive-action confirm — `Alert.alert()` on native
 * (the RN equivalent of web's `confirm()`, spec §8), `window.confirm()` on
 * react-native-web. react-native-web's `Alert.alert` is a silent no-op, so
 * without this split every confirm-gated action (delete listing, cancel
 * booking) was untappable in the `expo start --web` smoke-test target this
 * team uses in place of a simulator.
 */
export function confirmDestructive({
  title,
  message,
  confirmText,
  cancelText = "Never mind",
}: {
  title: string;
  message: string;
  confirmText: string;
  cancelText?: string;
}): Promise<boolean> {
  if (Platform.OS === "web") {
    return Promise.resolve(typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`));
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelText, style: "cancel", onPress: () => resolve(false) },
        { text: confirmText, style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Informational one-button alert, with the same native/web split as `confirmDestructive`. */
export function notify(title: string, message: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [{ text: "OK", onPress: () => resolve() }], {
      cancelable: true,
      onDismiss: () => resolve(),
    });
  });
}
