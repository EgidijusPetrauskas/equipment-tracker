import Link from "next/link";
import { LanguageSwitch } from "@/components/language-switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n/text";
import { requireAppPage } from "@/lib/session";

export default async function AccountPage() {
  const user = await requireAppPage();
  const { t } = await getI18n();
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{t.account.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {fill(t.account.signedInAs, {
            name: user.name,
            email: user.email,
            role: t.roles[user.role],
          })}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t.language.label}</CardTitle>
          <CardDescription>{t.language.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <LanguageSwitch />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.account.authenticatorTitle}</CardTitle>
          <CardDescription>
            {user.twoFactorEnabled
              ? t.account.authenticatorOn
              : t.account.authenticatorOff}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {user.twoFactorEnabled ? (
            <p className="text-sm">{t.account.authenticatorEnabled}</p>
          ) : (
            <Link
              href="/setup-2fa"
              className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              {t.account.setUp}
            </Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
