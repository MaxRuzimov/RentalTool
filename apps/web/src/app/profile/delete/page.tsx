import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import DeleteAccountForm from "./DeleteAccountForm";

// Route protection (same convention as /profile and /profile/payouts):
// server-side check, not a client-only redirect, so a signed-out visitor
// never sees a flash of protected content.
export default async function DeleteAccountPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirectTo=/profile/delete");
  }

  return <DeleteAccountForm />;
}
