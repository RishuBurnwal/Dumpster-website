// Directory search against the DB of record.
//
// This replaces the hardcoded demo array that previously lived in src/lib/site-data.ts. The public
// site now reads real listings from /api/v1/directory/search, which queries the `companies` table.
//
// Matching is done in SQL (src/server/directory/repository.ts) across name, city, state and ZIP.
// The listings query runs when the visitor commits a search (Search, Enter, or a picked place).
// Typing only asks /directory/locations for the suggestion dropdown.
import { useCallback, useEffect, useRef, useState } from "react";

/** A published listing as returned by the API. */
export type Listing = {
  id: number;
  name: string;
  slug: string;
  website: string | null;
  /** ZIP is a STRING: char(5) so "01001" keeps its leading zero instead of becoming 1001. */
  zip: string | null;
  city: string | null;
  stateCode: string | null;
  /** Full state name, e.g. "Kentucky". */
  stateName: string | null;
  country: string;
  yards: number[];
};

export type PlaceSuggestion = {
  kind: "city" | "state" | "zip";
  label: string;
  city: string;
  stateCode: string;
  stateName: string;
  stateSlug: string;
  zip: string;
  count: number;
};

/** The sentence shown on a suggestion row. A click stores this, not the typed prefix. */
export function suggestionText(place: PlaceSuggestion): string {
  if (place.kind === "zip") {
    return [place.zip, place.city, place.stateName || place.stateCode, "United States"]
      .filter(Boolean)
      .join(", ");
  }
  if (place.kind === "city") {
    return [place.city, place.stateName || place.stateCode, "United States"].filter(Boolean).join(", ");
  }
  return [place.stateName || place.label, "United States"].filter(Boolean).join(", ");
}

async function fetchPlaces(term: string): Promise<PlaceSuggestion[]> {
  const params = new URLSearchParams({ q: term, limit: "8" });
  const res = await fetch(`/api/v1/directory/locations?${params.toString()}`, {
    headers: { accept: "application/json" },
  });
  if (!res.ok) return [];
  const body = (await res.json()) as { data?: { places?: PlaceSuggestion[] } };
  return body.data?.places ?? [];
}

/**
 * Turn a submitted box value into a place.
 * A bare ZIP stays a ZIP. A suggestion sentence ("City, State, United States") maps back to that place.
 */
export async function resolveCommittedPlace(term: string): Promise<PlaceSuggestion | null> {
  const v = term.trim();
  if (!v) return null;
  if (/^\d{5}$/.test(v)) return resolvePlace(v);
  const body = v.replace(/,\s*United States$/i, "").trim();
  const zipLead = /^(\d{5})\b/.exec(body);
  if (zipLead?.[1]) return resolvePlace(zipLead[1]);
  const exact = await resolvePlace(body);
  if (exact) return exact;
  const comma = body.lastIndexOf(",");
  if (comma <= 0) return null;
  const city = body.slice(0, comma).trim();
  const state = body.slice(comma + 1).trim().toLowerCase();
  const places = await fetchPlaces(city);
  return (
    places.find(
      (p) =>
        p.city.toLowerCase() === city.toLowerCase() &&
        (p.stateName.toLowerCase() === state || p.stateCode.toLowerCase() === state),
    ) ??
    places.find((p) => p.kind === "state" && (p.stateName.toLowerCase() === state || p.label.toLowerCase() === state)) ??
    null
  );
}

/** What the query looked like, which decides which location fields a card shows. */
export type QueryKind = "zip" | "city" | "state" | "other";

export type SearchState = {
  results: Listing[];
  loading: boolean;
  error: string | null;
  /** True when the server capped the result set. */
  truncated: boolean;
  /** Mirrors the query shape so cards can show the right location fields. */
  queryKind: QueryKind;
};

/** One published listing by slug, or null when it is missing or unpublished. */
export async function findListingBySlug(slug: string): Promise<Listing | null> {
  const res = await fetch(`/api/v1/directory/companies/${encodeURIComponent(slug)}`, {
    headers: { accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`);
  const body = (await res.json()) as { data?: { listing?: Listing } };
  return body.data?.listing ?? null;
}

export async function resolvePlace(term: string): Promise<PlaceSuggestion | null> {
  const res = await fetch(`/api/v1/directory/resolve?q=${encodeURIComponent(term.trim())}`, {
    headers: { accept: "application/json" },
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { data?: { place?: PlaceSuggestion | null } };
  return body.data?.place ?? null;
}

export const PLACE_DEBOUNCE_MS = 280;

/** How many places the dropdown offers before the "View all" row. */
export const PLACE_SUGGESTION_LIMIT = 5;

const EMPTY: SearchState = {
  results: [],
  loading: false,
  error: null,
  truncated: false,
  queryKind: "other",
};

/**
 * A search already resolved on the server, handed to `useDirectorySearch` as its starting state.
 *
 * Without this the first paint of a page carrying a term renders the empty state, because the
 * fetch lives in an effect and effects do not run while server rendering. A visitor arriving on a
 * shared link, or a crawler, would be told there is nothing here. Passing the rows in means the
 * served HTML already has them.
 */
export type InitialSearch = SearchState;

/**
 * Company search for a *committed* term (Search click, Enter, or a picked suggestion).
 *
 * Typing must not call this. Each keystroke used to hit `/directory/search` (BUG-082) and
 * re-filter the list under the box. The reference site only loads listings after a place is
 * chosen. An empty term is "not searched yet", not "every listing in the country".
 */
export function useDirectorySearch(
  term: string,
  size: string,
  initial?: InitialSearch,
): SearchState {
  // `useState` reads this only on the first render, so later typing still replaces it wholesale.
  const [state, setState] = useState<SearchState>(initial ?? EMPTY);
  // Location pages already resolved this term on the server. A mount refetch set loading=true and
  // flashed “Searching…” over real cards (BUG-095). Skip that first client trip; later term/size
  // changes still fetch.
  const skipSeededFetch = useRef(Boolean(initial && term.trim()));

  const fetchNow = useCallback(async (q: string, s: string, signal: AbortSignal) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setState(EMPTY);
      return;
    }
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const params = new URLSearchParams();
    params.set("q", trimmed);
    if (s) params.set("size", s);
    try {
      const res = await fetch(`/api/v1/directory/search?${params.toString()}`, {
        signal,
        headers: { accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Search failed (${res.status})`);
      const body = (await res.json()) as {
        data?: { results?: Listing[]; truncated?: boolean; queryKind?: QueryKind };
      };
      const results = body.data?.results ?? [];
      setState({
        results,
        loading: false,
        error: null,
        truncated: Boolean(body.data?.truncated),
        queryKind: body.data?.queryKind ?? "other",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setState({
        results: [],
        loading: false,
        error: "Search is unavailable right now.",
        truncated: false,
        queryKind: "other",
      });
    }
  }, []);

  useEffect(() => {
    const trimmed = term.trim();
    if (!trimmed) {
      setState(EMPTY);
      return;
    }
    if (skipSeededFetch.current) {
      skipSeededFetch.current = false;
      return;
    }
    const controller = new AbortController();
    void fetchNow(term, size, controller.signal);
    return () => controller.abort();
  }, [term, size, fetchNow]);

  return state;
}

/**
 * Places matching a partial term, for the search box's suggestion list.
 *
 * Kept apart from `useDirectorySearch` on purpose. That hook answers "which companies match?", which
 * is the wrong question for a dropdown: naming one business out of forty tells the user nothing. This
 * asks "which places match?", so the box offers somewhere to search.
 *
 * A partial word ("dal") is the normal input, so results are NOT cleared while a request is in
 * flight and a failed request leaves the previous list in place rather than blinking the menu shut.
 */
export function usePlaceSuggestions(term: string): PlaceSuggestion[] {
  const [places, setPlaces] = useState<PlaceSuggestion[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const id = window.setTimeout(async () => {
      const params = new URLSearchParams();
      const t = term.trim();
      if (!t) {
        setPlaces([]);
        return;
      }
      params.set("q", t);
      params.set("limit", String(PLACE_SUGGESTION_LIMIT));
      try {
        const res = await fetch(`/api/v1/directory/locations?${params.toString()}`, {
          signal: controller.signal,
          headers: { accept: "application/json" },
        });
        if (!res.ok) return;
        const body = (await res.json()) as { data?: { places?: PlaceSuggestion[] } };
        setPlaces(body.data?.places ?? []);
      } catch (err) {
        // An aborted request is the normal case while typing; anything else keeps the last list.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }, PLACE_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [term]);

  return places;
}

/**
 * Format a listing's location for display, following the query shape:
 *
 *   zip   -> "40202, Louisville, Kentucky, United States"  (ZIP, city, state, country)
 *   city  -> "Louisville, Kentucky, United States"         (no ZIP on the card)
 *                                                           (a city named like its state uses the
 *                                                            abbreviation: "New York, NY, ...")
 *   other -> as `zip`
 *   state -> handled by `formatStateLocation`, below
 */
export function formatLocation(
  l: Pick<Listing, "zip" | "city" | "stateCode" | "stateName" | "country">,
  kind: QueryKind,
): string {
  // The state's FULL name, matching how the reference site labels a result ("Los Angeles,
  // California"). `sameNames` handles the one case that would otherwise read oddly -- a city
  // sharing its state's name -- by falling back to the abbreviation, so "New York, New York"
  // renders as "New York, NY". The code is also the fallback when a name is missing.
  const stateLabel = sameNames(l.city, l.stateName) ? l.stateCode : l.stateName || l.stateCode;
  const place = [l.city, stateLabel].filter(Boolean).join(", ");
  const tail = [place, l.country].filter(Boolean).join(", ");
  if (kind === "city") return tail;
  // ZIP first when we are showing it, so it lines up across cards.
  return [l.zip, tail].filter(Boolean).join(", ");
}

/**
 * True when a city's name and its state's FULL name are the same name.
 *
 * Comparison ignores case, collapses runs of whitespace, and drops punctuation, so "New York",
 * "new  york" and "New York." all match. The abbreviation is deliberately not compared: "New York,
 * NY" genuinely differs from "New York, New York", and the short form is the one we want to keep.
 */
export function sameNames(city: string | null, stateName: string | null): boolean {
  const norm = (v: string) =>
    v
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, "")
      .replace(/\s+/g, " ");
  if (!city || !stateName) return false;
  return norm(city) === norm(stateName);
}

/**
 * A state-level result shows the state's FULL name and never the 2-letter code, because the query
 * was the state itself. Falls back to the abbreviation only if the name is missing.
 */
export function formatStateLocation(
  l: Pick<Listing, "stateCode" | "stateName" | "country">,
): string {
  const name = l.stateName || l.stateCode;
  return [name, l.country].filter(Boolean).join(", ");
}
