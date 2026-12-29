import { AuthCard } from "@/components/auth-card";
import { TwoFactorForm } from "@/components/two-factor-form";
import { getI18n } from "@/i18n/server";

export default async function TwoFactorPage() {
  const { t } = await getI18n();
  return (
    <AuthCard title={t.auth.twoFactor.title} description={t.auth.twoFactor.description}>
      <TwoFactorForm />
    </AuthCard>
  );
}
