import { STATE_SHAPES } from "@/components/site/state-shapes";
import { cn } from "@/lib/utils";

/** State silhouette. Fill follows currentColor so the orange menu and the locations page can each set the color. */
export function StateShapeIcon({ code, className }: { code: string; className?: string }) {
  const d = STATE_SHAPES[code.toUpperCase()];
  if (!d) return null;
  return (
    <svg viewBox="0 0 100 100" className={cn("h-9 w-9", className)} aria-hidden="true">
      <path fill="currentColor" d={d} />
    </svg>
  );
}
