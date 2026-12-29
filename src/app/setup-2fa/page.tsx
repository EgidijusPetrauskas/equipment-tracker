import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { SetupTwoFactorForm } from "@/components/setup-two-factor-form";
import { getCurrentUser } from "@/lib/session";

export default async function SetupTwoFactorPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (user.mustChangePassword) {
    redirect("/change-password");
  }
  if (user.twoFactorEnabled) {
    redirect("/account");
  }
  const required = user.role === "admin";
  return (
    <AuthCard
      title="Set up authenticator"
      description={
        required
          ? "Admins must use an authenticator app before they can open the rest of the app."
          : "Add an authenticator app for a second sign-in step."
      }
    >
      <SetupTwoFactorForm required={required} />
    </AuthCard>
  );
}
