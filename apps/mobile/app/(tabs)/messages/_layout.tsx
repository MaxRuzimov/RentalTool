import { Stack } from "expo-router";

/** Messages tab's stack — the inbox. Threads open as a root-stack screen (app/conversation/[id].tsx) so the tab bar and keyboard don't compete for space. */
export default function MessagesLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
