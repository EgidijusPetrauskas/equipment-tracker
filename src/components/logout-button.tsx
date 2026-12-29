"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { authClient } from "@/lib/auth-client";

export function LogoutButton({ className }: { className?: string }) {
  const router = useRouter();
  const { t } = useI18n();

  async function logout() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <Button
      type="button"
      variant="outline"
      className={className ? `h-11 min-h-11 ${className}` : "h-11 min-h-11"}
      onClick={logout}
    >
      {t.common.logOut}
    </Button>
  );
}
