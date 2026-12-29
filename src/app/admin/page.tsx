import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n/text";
import { requireAdminPage } from "@/lib/session";
import { listUsers } from "@/lib/users";

export default async function AdminPage() {
  await requireAdminPage();
  const users = await listUsers();
  const activeAdmins = users.filter((user) => user.role === "admin" && !user.banned).length;
  const { t, plural, timeZone } = await getI18n();

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t.admin.users}</CardTitle>
          <CardDescription>
            {plural(t.admin.manageable, users.length)}{" "}
            {activeAdmins === 1
              ? t.admin.oneActiveAdmin
              : plural(t.admin.activeAdmins, activeAdmins)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/admin/users"
            className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground"
          >
            {t.admin.openUsers}
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.admin.timezoneTitle}</CardTitle>
          <CardDescription>
            {fill(t.admin.timezone, { timezone: timeZone })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm font-medium">{timeZone}</p>
        </CardContent>
      </Card>
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>{t.admin.activityTitle}</CardTitle>
          <CardDescription>
            {t.admin.activitySummary}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/admin/activity"
            className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm font-medium hover:bg-muted"
          >
            {t.admin.openActivity}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
