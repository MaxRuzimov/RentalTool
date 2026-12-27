import ListingForm from "@/components/ListingForm";
import LoggedOutGate from "@/components/LoggedOutGate";
import { useAuth } from "@/lib/auth/AuthProvider";

/** "List a tool" (M22) — mobile counterpart of web's /listings/new. */
export default function NewListingScreen() {
  const { user } = useAuth();
  if (!user) {
    return <LoggedOutGate message="Log in to list a tool." icon="toolbox-outline" />;
  }
  return <ListingForm mode="create" />;
}
