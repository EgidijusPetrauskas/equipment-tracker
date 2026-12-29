import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { requireAdminPage } from "@/lib/session";

const LINKS = [
  { href: "/admin", label: "overview" },
  { href: "/admin/users", label: "users" },
  { href: "/admin/activity", label: "activity" },
] as const;

export default async function AdminLayout({
  children,
}: LayoutProps<"/admin">) {
  await requireAdminPage();
  const { t } = await getI18n();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{t.admin.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.admin.description}
          </p>
        </div>
        <nav className="flex flex-wrap gap-2">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted"
            >
              {t.admin[link.label]}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}
