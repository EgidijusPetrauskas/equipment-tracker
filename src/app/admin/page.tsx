import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAppTimezone } from "@/lib/env";
import { requireAdminPage } from "@/lib/session";
import { listUsers } from "@/lib/users";

export default async function AdminPage() {
  await requireAdminPage();
  const users = await listUsers();
  const activeAdmins = users.filter((user) => user.role === "admin" && !user.banned).length;
  const timezone = getAppTimezone();

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          <CardDescription>
            {users.length} {users.length === 1 ? "person" : "people"} can be managed here.
            {activeAdmins === 1
              ? " There is one active admin. That account cannot be disabled or demoted."
              : ` ${activeAdmins} active admins.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/admin/users"
            className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground"
          >
            Open users
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Company timezone</CardTitle>
          <CardDescription>
            Dates in the app use this timezone. It is set with the APP_TIMEZONE
            environment variable on the hosting, currently {timezone}. There is no
            editor on this screen.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm font-medium">{timezone}</p>
        </CardContent>
      </Card>
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>Activity log</CardTitle>
          <CardDescription>
            See who added or changed users, roles, equipment, sites, employees, and
            movements.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/admin/activity"
            className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm font-medium hover:bg-muted"
          >
            Open activity log
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
