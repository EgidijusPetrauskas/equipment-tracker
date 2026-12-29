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
import { canAccessNav } from "@/lib/permissions";
import type { SessionUser } from "@/lib/session-user";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home, key: "home" },
  { href: "/equipment", label: "Equipment", icon: Wrench, key: "equipment" },
  { href: "/sites", label: "Sites", icon: MapPin, key: "sites" },
  { href: "/employees", label: "Employees", icon: Users, key: "employees" },
  { href: "/reports", label: "Reports", icon: ClipboardList, key: "reports" },
  { href: "/admin", label: "Admin", icon: Shield, key: "admin" },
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
  const hideChrome = AUTH_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (hideChrome || !user) {
    return <div className="flex min-h-full flex-1 flex-col bg-background px-4 py-6">{children}</div>;
  }

  const items = NAV_ITEMS.filter((item) => canAccessNav(user.role, item.key));
  const phoneCols = Math.min(items.length + 1, 6);

  return (
    <div className="flex min-h-full flex-1 bg-background">
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:flex md:flex-col">
        <div className="flex items-center gap-2 px-5 py-5">
          <HardHat className="size-5" />
          <div>
            <p className="font-heading text-sm font-semibold">Equipment Tracker</p>
            <p className="text-xs text-muted-foreground">Warehouse and sites</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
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
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t px-4 py-4">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <p className="mt-1 text-xs capitalize text-muted-foreground">{user.role}</p>
          <div className="mt-3 flex flex-col gap-2">
            <Link href="/account" className="text-sm underline-offset-4 hover:underline">
              Account
            </Link>
            <LogoutButton className="w-full" />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b px-4 py-3 md:hidden">
          <div className="flex items-center gap-2">
            <HardHat className="size-5" />
            <div>
              <p className="font-heading text-sm font-semibold">Equipment Tracker</p>
              <p className="text-xs text-muted-foreground">{user.name}</p>
            </div>
          </div>
          <LogoutButton />
        </header>
        <main className="min-w-0 flex-1 px-4 py-5 pb-24 md:px-8 md:pb-8">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 backdrop-blur md:hidden">
          <ul
            className="grid"
            style={{ gridTemplateColumns: `repeat(${phoneCols}, minmax(0, 1fr))` }}
          >
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "flex flex-col items-center gap-1 px-1 py-2 text-[11px]",
                      active ? "font-medium text-foreground" : "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                href="/account"
                className={cn(
                  "flex flex-col items-center gap-1 px-1 py-2 text-[11px]",
                  pathname === "/account"
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                <UserRound className="size-4" />
                Account
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  );
}
