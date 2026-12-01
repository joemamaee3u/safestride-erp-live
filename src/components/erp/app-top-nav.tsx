import { Link, useRouterState } from "@tanstack/react-router";
import { ERP_NAV } from "@/lib/erp-nav";
import { cn } from "@/lib/utils";

export function AppTopNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (to: string) =>
    to === "/erp"
      ? pathname === "/erp" || pathname === "/erp/"
      : pathname.startsWith(to);

  return (
    <nav
      aria-label="ERP navigation"
      className="sticky top-16 z-10 w-full border-b bg-background/95 backdrop-blur"
    >
      <div className="mx-auto flex max-w-7xl overflow-x-auto px-4 py-2 md:px-8">
        {ERP_NAV.map((group, groupIndex) => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label}
            className="flex shrink-0 items-center"
          >
            {groupIndex > 0 && (
              <span
                aria-hidden="true"
                className="mx-2 h-6 border-l border-border"
              />
            )}
            <div className="flex shrink-0 items-center gap-1">
              {group.items.map((item) => {
                const active = isActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    title={item.title}
                    className={cn(
                      "inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-secondary font-medium text-secondary-foreground"
                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{item.title}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}
