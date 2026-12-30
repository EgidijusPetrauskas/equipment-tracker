"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  HardHat,
  Home,
  MapPin,
  Shield,
  UserRound,
  Users,
  Wrench,
} from "lucide-react";
import { cn } from "cn";
import { LogoutButton } from "@/components/logout-button";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { canAccessNav } from "@/lib/permissions";
import type { SessionUser } from "@/lib/session-user";

const NAV_ITEMS = [
  { href: "/", icon: Home, key: "home" },
  { href: "/equipment", icon: Wrench, key: "equipment" },
  { href: "/sites", icon: MapPin, key: "sites" },
  { href: "/employees", icon: Users, key: "employees" },
  { href: "/reports", icon: ClipboardList, key: "reports" },
  { href: "/admin", icon: Shield, key: "admin" },
] as const;

const AUTH_PATHS = ["/login", "/login/two-factor", "/change-password", "/setup-2fa"];

function isActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: SessionUser | null;
}) {
  const pathname = usePathname();
  const { t } = useI18n();
  const hideChrome = AUTH_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (hideChrome || !user) {
    return <div className="flex min-h-full flex-1 flex-col bg-background px-4 py-6">{children}</div>;
  }

  const items = NAV_ITEMS.filter((item) => canAccessNav(user.role, item.key));

  return (
    <div className="flex min-h-full flex-1 bg-background">
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:flex md:flex-col">
        <div className="flex items-center gap-2 px-5 py-5">
          <HardHat className="size-5" />
          <div>
            <p className="font-heading text-sm font-semibold">{t.app.name}</p>
            <p className="text-xs text-muted-foreground">{t.app.tagline}</p>
          </div>
        </div>
        <nav aria-label={t.nav.main} className="flex flex-1 flex-col gap-1 px-3">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
                  active
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-sidebar-foreground hover:bg-muted",
                )}
              >
                <Icon className="size-4" />
                {t.nav[item.key]}
              </Link>
            );
          })}
        </nav>
        <div className="border-t px-4 py-4">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.roles[user.role]}</p>
          <div className="mt-3 flex flex-col gap-2">
            <Link href="/account" className="text-sm underline-offset-4 hover:underline">
              {t.nav.account}
            </Link>
            <LogoutButton className="w-full" />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b px-4 py-3 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <HardHat className="size-5 shrink-0" />
            <div className="min-w-0">
              <p className="font-heading text-sm font-semibold">{t.app.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.name}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/account"
              aria-label={t.nav.account}
              className={cn(
                buttonVariants({ variant: pathname === "/account" ? "secondary" : "outline" }),
                "size-11",
              )}
            >
              <UserRound className="size-5" />
            </Link>
            <LogoutButton />
          </div>
        </header>
        <main className="min-w-0 flex-1 bg-muted px-4 py-5 pb-24 md:px-8 md:pb-8">{children}</main>
        <nav
          aria-label={t.nav.main}
          className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 backdrop-blur md:hidden"
        >
          <ul className="flex">
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href} className="flex-auto">
                  <Link
                    href={item.href}
                    className={cn(
                      "flex flex-col items-center gap-1 px-0.5 py-2 text-[11px]",
                      active ? "font-medium text-foreground" : "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                    {t.nav[item.key]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
