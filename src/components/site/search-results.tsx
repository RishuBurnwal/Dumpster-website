// The results presentation for a directory search, in ONE place.
//
// Both the home page and /search render this, so the two never drift apart again. Before this, the
// home page had its own listing block and /search had another, which is why pressing Enter appeared to
// move the user to a different-looking page for the same data.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CompanyCard, StateCard } from "@/components/site/primitives";
import type { Listing, QueryKind } from "@/lib/directory";
import { PINNED_LISTINGS } from "@/lib/pinned-listings";
import { readRememberedSearch } from "@/lib/zip-memory";

/** Collapse state hits into one card per state, largest first. */
export function groupByState(results: Listing[]) {
  const byName = new Map<string, { stateName: string; country: string; count: number }>();
  for (const r of results) {
    const key = r.stateName || r.stateCode || "Unknown";
    const entry = byName.get(key) ?? { stateName: key, country: r.country, count: 0 };
    entry.count += 1;
    byName.set(key, entry);
  }
  return [...byName.values()].sort(
    (a, b) => b.count - a.count || a.stateName.localeCompare(b.stateName),
  );
}

/** Cards fill the available row; leftover cells stay empty instead of stretching one card. */
const CARD_GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-5";

/** How many more results each "Show more" press reveals. */
const PAGE = 24;

export function SearchResults({
  results,
  queryKind,
  query,
  loading,
  truncated,
  size,
  onClearSize,
  listCompanies = false,
}: {
  results: Listing[];
  queryKind: QueryKind;
  /** The committed query; empty means "show all", used for the headings. */
  query: string;
  loading: boolean;
  truncated: boolean;
  size: string;
  onClearSize?: () => void;
  /**
   * When true, skip the one-card-per-state summary. State *pages* already are that place, so
   * grouping behind “View companies” looks like the listings failed to load (BUG-095).
   */
  listCompanies?: boolean;
}) {
  const hasQuery = query.trim().length > 0;
  const pin = hasQuery && !loading && results.length > 0;
  const visibleCount = results.length + (pin ? PINNED_LISTINGS.length : 0);
  // Which state the user opened from a summary card. A state query answers with one card per
  // state, so without this the user could never reach the companies inside a state.
  const [expandedState, setExpandedState] = useState<string | null>(null);

  /**
   * How many company cards are actually in the DOM.
   *
   * The search returns up to 200 listings, and each card carries four size buttons and a quote link.
   * Rendering all of them at once produced a page roughly 33,000px tall with 150+ links on a phone,
   * which is what made the mobile view feel broken. Cards are revealed a page at a time instead.
   */
  const [shown, setShown] = useState(PAGE);
  const [searched, setSearched] = useState(query);
  const addressText = (searched || query).trim();

  // A new answer starts from the first page again, or a long list from the previous search would
  // stay open and hide the new results below a wall of old cards.
  useEffect(() => setShown(PAGE), [query, size]);
  useEffect(() => {
    const apply = () => setSearched(readRememberedSearch() || query);
    apply();
    window.addEventListener("yardrelay-search", apply);
    return () => window.removeEventListener("yardrelay-search", apply);
  }, [query]);

  // A new query answers a new question, so any previously opened state no longer applies.
  useEffect(() => setExpandedState(null), [query]);

  // Nothing typed yet: invite a search rather than dumping a listing on the user.
  if (!hasQuery && results.length === 0 && !loading) {
    return (
      <div className="mt-6 rounded-lg border bg-card p-8 text-center">
        <h2 className="text-2xl font-extrabold">Search to see local providers</h2>
        <p className="mx-auto mt-3 max-w-xl leading-7 text-muted-foreground">
          Enter a ZIP code, city, or state above to see the listed companies serving that area.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-bold text-muted-foreground" aria-live="polite">
            {loading
              ? "Searching…"
              : `${visibleCount} ${visibleCount === 1 ? "company" : "companies"}`}
            {truncated && !loading ? " (showing the first 200)" : ""}
          </p>
          <h2 className="mt-2 text-3xl font-extrabold">
            {hasQuery ? `Results for “${query}”` : "Top providers"}
          </h2>
        </div>
        <Button asChild variant="outline">
          <Link to="/quote" search={{ company: "" }}>
            Submit a quote request
          </Link>
        </Button>
      </div>

      {loading && results.length === 0 ? (
        <div className={CARD_GRID}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-lg border bg-card" />
          ))}
        </div>
      ) : results.length ? (
        queryKind === "state" && !expandedState && !listCompanies ? (
          <div className={CARD_GRID}>
            {pin ? <PinnedCards addressText={addressText} /> : null}
            {groupByState(results).map((group) => (
              <StateCard
                key={group.stateName}
                stateName={group.stateName}
                country={group.country}
                count={group.count}
                onSelect={() => setExpandedState(group.stateName)}
              />
            ))}
          </div>
        ) : (
          <>
            <div className={CARD_GRID}>
              {pin ? <PinnedCards addressText={addressText} /> : null}
              {results.slice(0, shown).map((company) => (
                <CompanyCard key={company.slug} company={company} kind={queryKind} />
              ))}
            </div>
            {shown < results.length && (
              <div className="text-center">
                <Button type="button" variant="outline" onClick={() => setShown((n) => n + PAGE)}>
                  Show {Math.min(PAGE, results.length - shown)} more
                  <span className="ml-2 text-muted-foreground">
                    ({results.length - shown} left)
                  </span>
                </Button>
              </div>
            )}
          </>
        )
      ) : (
        <div className="rounded-lg border bg-card p-8 text-center">
          <h2 className="text-2xl font-extrabold">No listed companies found</h2>
          <p className="mx-auto mt-3 max-w-xl leading-7 text-muted-foreground">
            {hasQuery
              ? "Try a nearby ZIP code, a different size, or search by company name. You can still submit a quote request — requests are reviewed independently and do not require a matched listing."
              : "Try a different search."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link to="/quote" search={{ company: "" }}>
                Submit a free request
              </Link>
            </Button>
            {size && (
              <Button type="button" variant="outline" onClick={onClearSize}>
                Search any size
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PinnedCards({ addressText }: { addressText: string }) {
  return (
    <>
      {PINNED_LISTINGS.map((item) => (
        <CompanyCard
          key={item.listing.slug}
          company={item.listing}
          locationText={addressText}
        />
      ))}
    </>
  );
}
