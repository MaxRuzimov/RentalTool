import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { deleteAccountCore } from "@/lib/account/deleteAccountCore";

// deleteAccountCore (via the service-role client + auth.admin.*) needs
// Node, not Edge — same reasoning as the bookings cancel route.
export const runtime = "nodejs";

/**
 * Account-deletion spec (docs/design/account-deletion-spec.md, "Web: Server
 * Action + route handler") — mobile has no way to safely hold the
 * service-role key (needed for `auth.admin.updateUserById`'s ban call), so
 * mobile's own "delete account" flow calls this Route Handler over HTTP
 * instead of writing to the DB/calling admin APIs directly.
 *
 * Exact mirror of apps/web/src/app/api/bookings/[id]/cancel/route.ts's
 * bearer-token verification pattern: authenticated by a Supabase bearer
 * access token (`Authorization: Bearer <token>`), verified via
 * `authClient.auth.getUser(token)` against a plain anon-key client, then
 * delegates to `deleteAccountCore` — the same shared function the web Server
 * Action `deleteAccount` calls, identical guard/anonymize/ban behavior
 * through both entry points.
 */
export async function POST(request: Request): Promise<Response> {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : null;

  if (!token) {
    return Response.json({ status: "error", message: "Missing bearer token." }, { status: 401 });
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error("POST /api/account/delete: Supabase env vars are not set");
    return Response.json(
      { status: "error", message: "Could not delete your account. Please try again." },
      { status: 500 },
    );
  }

  // A plain (non-SSR, no cookies) anon-key client whose only job is
  // verifying the bearer token belongs to a real, current Supabase user — it
  // never touches any table itself.
  const authClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(token);

  if (authError || !user) {
    return Response.json({ status: "error", message: "Your session has expired. Please log in again." }, { status: 401 });
  }

  try {
    const result = await deleteAccountCore(user.id);
    const httpStatus = result.status === "error" ? 400 : 200;
    return Response.json(result, { status: httpStatus });
  } catch (err) {
    console.error("POST /api/account/delete: unexpected error", err);
    return Response.json(
      { status: "error", message: "Could not delete your account. Please try again." },
      { status: 500 },
    );
  }
}
