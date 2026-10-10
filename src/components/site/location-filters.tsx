import { X } from "lucide-react";
import type { FilterChip } from "@/lib/place-path";

export function LocationFilters({ chips, clearHref }: { chips: FilterChip[]; clearHref?: string }) {
  if (!chips.length) return null;
  return (
    <div className="relative z-0 flex flex-wrap items-center gap-2" aria-label="Active search filters">
      <span className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
        Filters
      </span>
      {chips.map((chip) => (
        <span
          key={`${chip.label}-${chip.value}`}
          className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm font-bold"
        >
          <span className="text-muted-foreground">{chip.label}:</span>
          {chip.href && chip.label !== "City" ? (
            <a href={chip.href} className="hover:text-primary">
              {chip.value}
            </a>
          ) : (
            <span>{chip.value}</span>
          )}
        </span>
      ))}
      {clearHref && (
        <a
          href={clearHref}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-muted-foreground hover:text-primary"
        >
          <X className="h-3.5 w-3.5" /> Clear ZIP
        </a>
      )}
    </div>
  );
}
