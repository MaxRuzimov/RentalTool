/**
 * Account deletion (docs/design/account-deletion-spec.md, "Mobile UI") — a
 * direct port of `cancelBooking`'s bearer-token pattern
 * (apps/mobile/src/lib/bookings/actions.ts): mobile has no service-role
 * Supabase client (banning `auth.users` and anonymizing `profiles` both need
 * one), so this calls the web app's `/api/account/delete` Route Handler
 * (backed by the shared `deleteAccountCore`,
 * apps/web/src/lib/account/deleteAccountCore.ts) instead of mutating
 * anything itself. Wrapped in try/catch per audit fixes batch 1 item 14's
 * convention — every exported action function returns a friendly error
 * instead of throwing with no UI feedback.
 */
import { supabase, API_BASE_URL } from "@/lib/supabase/client";

export type AccountActionState = { status: "success" } | { status: "error"; message: string };

const COPY = {
  sessionExpired: "Your session has expired. Please log in again.",
  deleteFailed: "Could not delete your account. Please try again.",
};

export async function deleteAccount(): Promise<AccountActionState> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const token = session?.access_token;
    if (!token) {
      return { status: "error", message: COPY.sessionExpired };
    }

    const response = await fetch(`${API_BASE_URL}/api/account/delete`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    const body = (await response.json().catch(() => null)) as AccountActionState | null;
    if (!body || (body.status !== "success" && body.status !== "error")) {
      return { status: "error", message: COPY.deleteFailed };
    }
    return body;
  } catch (err) {
    console.error("deleteAccount: unexpected error", err);
    return { status: "error", message: COPY.deleteFailed };
  }
}
