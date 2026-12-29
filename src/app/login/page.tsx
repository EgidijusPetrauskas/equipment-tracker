import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <AuthCard
      title="Sign in"
      description="Use the email and password given to you by an admin. There is no public sign-up."
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
