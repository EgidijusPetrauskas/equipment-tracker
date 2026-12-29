import { AuthCard } from "@/components/auth-card";
import { TwoFactorForm } from "@/components/two-factor-form";

export default function TwoFactorPage() {
  return (
    <AuthCard
      title="Authenticator code"
      description="Enter the 6-digit code from your authenticator app, or a backup code."
    >
      <TwoFactorForm />
    </AuthCard>
  );
}
