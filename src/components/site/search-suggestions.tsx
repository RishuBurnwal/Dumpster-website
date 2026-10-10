// The live suggestion dropdown for the search box, in ONE place.
//
// The /search page had this and the home page did not, which is why typing on the home page showed no
// suggestions. Both now render this component, so the two can never drift apart again.
//
// It offers PLACES, never companies. Naming one business out of the forty in a city tells the user
// nothing and makes the menu look like a result list; the menu's job is to help them say WHERE. The
// company list is the results area's job.
//
// It is deliberately presentational: the parent owns the query, the open state and the highlighted
// row, because the parent is what reacts to Arrow keys and to a row being chosen.
import { useState } from "react";
import type { PlaceSuggestion } from "@/lib/directory";

/**
 * What the visitor sees on the row.
 *
 * The pick-value (`place.label`) stays the discriminating key — a bare ZIP, `City, ST`, or the
 * state name — because that string is written into the search box and tokenised. Putting
 * "United States" into the query would AND-match extra words and change the results. The owner
 * asked to SEE zip+city+state+country (and city+state+country), so that format lives here only.
 */
function displayPlace(place: PlaceSuggestion): string {
  if (place.kind === "zip") {
    return [place.zip, place.city, place.stateName || place.stateCode, "United States"]
      .filter(Boolean)
      .join(", ");
  }
  if (place.kind === "city") {
    return [place.city, place.stateName || place.stateCode, "United States"]
      .filter(Boolean)
      .join(", ");
  }
  return [place.stateName || place.label, "United States"].filter(Boolean).join(", ");
}

/** How many suggestions to show before the "View all" row. */
export const MAX_SUGGESTIONS = 5;

export function SearchSuggestions({
  id,
  open,
  places,
  active,
  onHover,
  onPick,
  onViewAll,
  total,
}: {
  /** id for the <ul>, so the input can point at it with aria-controls. */
  id: string;
  open: boolean;
  places: PlaceSuggestion[];
  /** Index of the highlighted row; -1 when none. */
  active: number;
  onHover: (index: number) => void;
  /** A row was chosen (Enter or click): run the search for that place. */
  onPick: (value: string) => void;
  /** The "View all" row was chosen. */
  onViewAll: () => void;
  /** Matches for the typed term, so "View all N" can name a real number. */
  total: number;
}) {
  const rows = places.slice(0, MAX_SUGGESTIONS);
  const hasViewAll = total > rows.length;
  // Which row the pointer is over. Kept apart from `active` (the keyboard's choice) so the two can
  // never both paint a highlight, and the pointer's own highlight disappears when it leaves the list.
  const [hovered, setHovered] = useState(-1);

  if (!open || rows.length === 0) return null;

  /**
   * Exactly one row is highlighted: the one under the pointer, else the keyboard's choice.
   *
   * "View all" is part of the same numbering (it sits after the last place), so it is highlighted by
   * this one rule like every other row. It used to carry its own CSS `hover:` highlight as well,
   * which is why the last place and "View all" could both light up at once.
   */
  const isHighlighted = (i: number) => (hovered >= 0 ? i === hovered : i === active);

  return (
    <ul
      id={id}
      role="listbox"
      onMouseLeave={() => setHovered(-1)}
      // A row the pointer has already left must not stay lit: scrolling the list under a still
      // pointer fires no mouseleave, so the highlight is cleared here too.
      onScroll={() => setHovered(-1)}
      className="absolute inset-x-0 top-full z-[80] mt-2 isolate max-h-80 overflow-auto rounded-lg border bg-card py-1 text-left shadow-lg [background-color:var(--color-card)]"
    >
      {rows.map((place, i) => (
        <li key={`${place.city}-${place.stateCode}-${place.kind}`} role="presentation">
          <button
            type="button"
            id={`${id}-option-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => {
              setHovered(i);
              onHover(i);
            }}
            onClick={() => onPick(place.label)}
            className={`flex w-full cursor-pointer items-baseline justify-between gap-3 px-4 py-2 text-left text-sm ${
              isHighlighted(i) ? "bg-brand-soft" : "[background-color:var(--color-card)]"
            }`}
          >
            <span className="truncate font-bold text-foreground">{displayPlace(place)}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {place.count} {place.count === 1 ? "company" : "companies"}
            </span>
          </button>
        </li>
      ))}
      {hasViewAll && (
        <li role="presentation" className="border-t">
          <button
            type="button"
            id={`${id}-option-${rows.length}`}
            role="option"
            aria-selected={rows.length === active}
            onMouseEnter={() => {
              setHovered(rows.length);
              onHover(rows.length);
            }}
            onClick={onViewAll}
            className={`w-full cursor-pointer px-4 py-2 text-left text-sm font-bold text-primary ${
              isHighlighted(rows.length) ? "bg-brand-soft" : "[background-color:var(--color-card)]"
            }`}
          >
            View all {total} matches
          </button>
        </li>
      )}
    </ul>
  );
}
