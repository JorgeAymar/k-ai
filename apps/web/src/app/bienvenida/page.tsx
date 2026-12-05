import { requireUser } from "@/lib/session";
import { Onboarding } from "./onboarding";

export default async function Page() {
  const user = await requireUser();
  return <Onboarding needsConsent={!user.consentAt} />;
}
