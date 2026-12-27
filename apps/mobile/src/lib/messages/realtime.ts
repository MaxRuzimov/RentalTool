import { supabase } from "@/lib/supabase/client";

/**
 * Must be awaited before every `.channel(...).subscribe()` on
 * `public.messages`. Same race web's MessageThread/MessagesNavLink close
 * with `await getSession()`: the session is restored from AsyncStorage
 * asynchronously on cold start, and if the realtime socket's `phx_join`
 * goes out before that finishes it carries no access token. Supabase still
 * acks the join, but evaluates the `messages` SELECT policy as `anon` — so
 * the subscription silently receives zero rows forever. `setAuth()` with no
 * argument re-reads the token from supabase-js's own session-backed
 * `accessToken` callback, so the join is guaranteed to carry the user's JWT.
 *
 * RN ships a native global `WebSocket`, which realtime-js picks up directly
 * (see its websocket-factory) — no polyfill is needed beyond the
 * `react-native-url-polyfill` the client module already installs.
 */
export async function ensureRealtimeAuth(): Promise<void> {
  await supabase.auth.getSession();
  await supabase.realtime.setAuth();
}
