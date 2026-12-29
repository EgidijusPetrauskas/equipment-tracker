"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  HardHat,
  Home,
  MapPin,
  Shield,
  Users,
  Wrench,
} from "lucide-react";
import { cn } from "cn";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/equipment", label: "Equipment", icon: Wrench },
  { href: "/sites", label: "Sites", icon: MapPin },
  { href: "/employees", label: "Employees", icon: Users },
  { href: "/reports", label: "Reports", icon: ClipboardList },
  { href: "/admin", label: "Admin", icon: Shield },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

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
          {NAV_ITEMS.map((item) => {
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
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b px-4 py-3 md:hidden">
          <HardHat className="size-5" />
          <p className="font-heading text-sm font-semibold">Equipment Tracker</p>
        </header>
        <main className="flex-1 px-4 py-5 pb-24 md:px-8 md:pb-8">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 backdrop-blur md:hidden">
          <ul className="grid grid-cols-6">
            {NAV_ITEMS.map((item) => {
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
          </ul>
        </nav>
      </div>
    </div>
  );
}
