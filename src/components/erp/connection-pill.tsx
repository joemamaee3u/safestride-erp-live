import { Link } from "@tanstack/react-router";
import { isDatabaseConfigured } from "@/lib/backend-status";
import { cn } from "@/lib/utils";

export function ConnectionPill({ className }: { className?: string }) {
  return (
    <Link
      to="/erp/settings"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        isDatabaseConfigured
          ? "border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900"
          : "border-rose-800 bg-rose-800 text-white hover:bg-rose-900",
        className,
      )}
    >
      <span
        className="size-2 rounded-full bg-white"
      />
      {isDatabaseConfigured ? "Database configured" : "Database not connected"}
    </Link>
  );
}

