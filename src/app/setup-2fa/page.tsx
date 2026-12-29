import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { SetupTwoFactorForm } from "@/components/setup-two-factor-form";
import { getI18n } from "@/i18n/server";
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
  const { t } = await getI18n();
  return (
    <AuthCard
      title={t.auth.setup.title}
      description={required ? t.auth.setup.required : t.auth.setup.optional}
    >
      <SetupTwoFactorForm required={required} />
    </AuthCard>
  );
}
