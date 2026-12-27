import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client for use in Client Components (the browser).
 *
 * Reads and writes the auth session via cookies (not localStorage) so that
 * the same session is visible to Server Components, Server Actions, and
 * Route Handlers. Cookie handling is managed automatically by
 * `@supabase/ssr` — no custom `cookies` adapter is needed here.
 *
 * Create a new client per call site (cheap for plain REST calls); do not
 * hoist a single instance into module scope shared across unrelated
 * components.
 *
 * Caveat for Realtime: a fresh client's auth session is read from cookies
 * asynchronously, so a `.channel(...).subscribe()` issued immediately after
 * `createClient()` can send its `phx_join` frame before that session has
 * loaded — Supabase's realtime server still acks the join, but with no
 * access token Postgres evaluates RLS as the anon role and the subscriber
 * silently receives zero rows. Call site(s) that subscribe to Realtime
 * must `await supabase.auth.getSession()` (which also syncs the realtime
 * client's auth token) before calling `.channel(...).subscribe()`.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
