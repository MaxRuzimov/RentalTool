import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client — bypasses RLS entirely. Only for
 * server-side code that must write to tables with no `authenticated`/`anon`
 * write policy at all, such as `public.payments` (spec
 * docs/design/payments-spec-phase2.md §3/§4): `createCheckoutSession`'s
 * upsert and the Stripe webhook route handler, neither of which runs with a
 * real user session (the webhook has no session at all; the checkout
 * action's own session is only used to authorize *which* booking is being
 * paid for, not to perform the actual write).
 *
 * Deliberately NOT built on `@supabase/ssr`'s `createServerClient` (unlike
 * `./server.ts`) — this client never reads/writes auth cookies, never
 * refreshes a user session, and must never be imported into a Client
 * Component or any code path reachable from the browser. Built lazily (not
 * a module-level client) for the same "must not crash next build when
 * unconfigured" reason `payments/stripe.ts`'s `getStripe()` documents.
 */
// Explicit `SupabaseClient` type annotation (not `ReturnType<typeof
// createSupabaseClient>`): since `createClient` is a generic function and
// this module never calls it with an explicit `Database` type argument,
// `ReturnType<...>` would instantiate that generic with its *constraint*
// (`unknown`, since `Database` has no `extends` clause) rather than its
// default (`any`) — which silently turns every `.from(table)` row type into
// `never` everywhere this client is used. A plain `SupabaseClient` type
// reference uses the declared default instead, which is what every call
// site here actually wants (an untyped, `any`-rows client, same as every
// other Supabase client in this codebase — none of them pass a `Database`
// generic).
let serviceClient: SupabaseClient | null = null;

export function createServiceClient() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  }
  if (!serviceClient) {
    serviceClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
  }
  return serviceClient;
}
