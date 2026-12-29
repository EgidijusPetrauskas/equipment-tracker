import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { ChangePasswordForm } from "@/components/change-password-form";
import { getCurrentUser } from "@/lib/session";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (!user.mustChangePassword) {
    redirect("/");
  }
  return (
    <AuthCard
      title="Choose a new password"
      description="This account still uses a temporary password. Set a new one before continuing."
    >
      <ChangePasswordForm />
    </AuthCard>
  );
}
