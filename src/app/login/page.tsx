import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "@/components/login-form";
import { getI18n } from "@/i18n/server";

export default async function LoginPage() {
  const { t } = await getI18n();
  return (
    <AuthCard title={t.auth.login.title} description={t.auth.login.description}>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
