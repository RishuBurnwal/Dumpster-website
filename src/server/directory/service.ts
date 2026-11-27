// Public directory search, served from the DB of record.
import type { PoolLike } from "../identity/service";
import { pinnedListingBySlug } from "@/lib/pinned-listings";
import * as R from "./repository";
import type { Listing } from "./repository";

export type { Listing, PlaceSuggestion, DirectoryState, DirectoryCity, ResolvedPlace } from "./repository";

/** Cap on rows returned in one response, so a bare "a" cannot pull the whole table. */
export const MAX_RESULTS = 200;

export type SearchResult = {
  results: Listing[];
  /** True when the cap truncated the list, so the UI can say "showing first N". */
  truncated: boolean;
  total: number;
  /**
   * What the query looked like. The UI uses this to choose which location fields to show:
   * a ZIP query shows the ZIP, a city query does not, a state query shows the state's full name.
   */
  queryKind: R.QueryKind;
};

/**
 * Search published listings by free text and/or dumpster size.
 *
 * The term is matched anywhere in the name, city, state or ZIP (see the repository), so partial
 * input such as "8" or "dall" works without submitting. An empty term returns every published
 * listing, which is the "show all providers" state the owner asked for.
 */
export async function search(
  db: PoolLike,
  term: string,
  yard: string | null,
): Promise<SearchResult> {
  const { listings, kind } = await R.searchListings(db, term, yard, MAX_RESULTS);
  return {
    results: listings,
    truncated: listings.length === MAX_RESULTS,
    total: listings.length,
    queryKind: kind,
  };
}

/** One listing by slug, or null when it does not exist or is not published. */
export async function bySlug(db: PoolLike, slug: string): Promise<Listing | null> {
  return pinnedListingBySlug(slug) ?? R.findListingBySlug(db, slug);
}

/** Count of published listings. */
/**
 * Places matching a partial term, for the search box's live suggestion list.
 *
 * No tokenising and no size filter: the box is offering somewhere to search, and a partial word
 * like "dal" is the expected input, not a finished query.
 */
export async function suggestPlaces(
  db: PoolLike,
  term: string,
  limit: number,
): Promise<R.PlaceSuggestion[]> {
  return R.suggestPlaces(db, term, limit);
}

export async function count(db: PoolLike): Promise<number> {
  return R.countListings(db);
}

export async function listStates(db: PoolLike) {
  return R.listDirectoryStates(db);
}

export async function findState(db: PoolLike, stateParam: string) {
  return R.findDirectoryState(db, stateParam);
}

export async function listCities(db: PoolLike, stateSlug: string) {
  return R.listDirectoryCities(db, stateSlug);
}

export async function findCity(db: PoolLike, stateSlug: string, citySlug: string) {
  return R.findDirectoryCity(db, stateSlug, citySlug);
}

export async function findZip(db: PoolLike, zip: string) {
  return R.findDirectoryZip(db, zip);
}

export async function resolvePlace(db: PoolLike, term: string) {
  return R.resolvePlaceTerm(db, term);
}
