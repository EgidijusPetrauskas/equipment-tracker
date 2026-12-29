import Link from "next/link";
import { requireAppPage } from "@/lib/session";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function AccountPage() {
  const user = await requireAppPage();
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Signed in as {user.name} ({user.email}). Role: {user.role}.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Authenticator app</CardTitle>
          <CardDescription>
            {user.twoFactorEnabled
              ? "Two-step login is on for this account."
              : "Optional for managers and accountants. Required for admins."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {user.twoFactorEnabled ? (
            <p className="text-sm">Authenticator login is enabled.</p>
          ) : (
            <Link
              href="/setup-2fa"
              className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground"
            >
              Set up authenticator
            </Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
