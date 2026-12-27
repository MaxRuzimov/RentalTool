import { Stack } from "expo-router";

/** My listings tab's stack. The create/edit form opens as a root-stack screen (app/listings/new.tsx, app/listings/[id]/edit.tsx) so it's reachable from listing detail too. */
export default function MyListingsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
