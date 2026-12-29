import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { ChangePasswordForm } from "@/components/change-password-form";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/session";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (!user.mustChangePassword) {
    redirect("/");
  }
  const { t } = await getI18n();
  return (
    <AuthCard
      title={t.auth.changePassword.title}
      description={t.auth.changePassword.description}
    >
      <ChangePasswordForm />
    </AuthCard>
  );
}
