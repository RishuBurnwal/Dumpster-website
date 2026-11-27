import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { LocationDotIcon } from "@/components/site/ref-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_SUGGESTIONS, SearchSuggestions } from "@/components/site/search-suggestions";
import { LocationFilters } from "@/components/site/location-filters";
import {
  resolveCommittedPlace,
  suggestionText,
  usePlaceSuggestions,
  type PlaceSuggestion,
} from "@/lib/directory";
import { hrefPartsForPlace, type FilterChip } from "@/lib/place-path";
import { looksLikeZip } from "@/lib/site-data";
import { cn } from "@/lib/utils";
import { readRememberedSearch, readRememberedZip, rememberSearch, rememberZip } from "@/lib/zip-memory";

export function goToPlace(
  navigate: ReturnType<typeof useNavigate>,
  place: PlaceSuggestion,
) {
  const parts = hrefPartsForPlace(place);
  if (!parts.city) {
    void navigate({ to: "/dumpster-rental/$state", params: { state: parts.state } });
    return;
  }
  void navigate({
    to: "/dumpster-rental/$state/$city",
    params: { state: parts.state, city: parts.city },
    search: parts.zipcode ? { zipcode: Number(parts.zipcode) } : {},
  });
}

export function DirectorySearchBar({
  id,
  initialText = "",
  onUnresolved,
  actionLabel = "Search",
  placeholder = "ZIP code, city, or state",
}: {
  id: string;
  initialText?: string;
  /** Company-name (or unmatched) searches stay on the current page. */
  onUnresolved?: (term: string) => void;
  actionLabel?: string;
  placeholder?: string;
}) {
  const navigate = useNavigate();
  const [text, setText] = useState(initialText);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [tickSettled, setTickSettled] = useState(() => /^\d{5}$/.test(initialText.trim()));
  const boxRef = useRef<HTMLFormElement>(null);
  const places = usePlaceSuggestions(text);
  const suggestionCount = Math.min(places.length, MAX_SUGGESTIONS);

  const zipReady = /^\d{5}$/.test(text.trim());

  useEffect(() => {
    const apply = () => {
      const next = readRememberedSearch() || initialText || readRememberedZip();
      setText(next);
      setTickSettled(/^\d{5}$/.test(next.trim()));
    };
    apply();
    window.addEventListener("yardrelay-search", apply);
    return () => window.removeEventListener("yardrelay-search", apply);
  }, [initialText]);

  useEffect(() => {
    if (!zipReady) setTickSettled(false);
  }, [zipReady]);

  useEffect(() => {
    if (!zipReady) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setTickSettled(true);
  }, [zipReady]);

  useEffect(() => {
    if (open && suggestionCount > 0) setActive(0);
  }, [open, suggestionCount, text]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const commitPlace = (place: PlaceSuggestion) => {
    const chosen = suggestionText(place);
    setText(chosen);
    setOpen(false);
    setActive(-1);
    setError("");
    rememberSearch(chosen);
    if (/^\d{5}$/.test(place.zip)) rememberZip(place.zip);
    goToPlace(navigate, place);
  };

  const commitZip = async (zip: string) => {
    rememberSearch(zip);
    rememberZip(zip);
    setText(zip);
    setOpen(false);
    setActive(-1);
    setError("");
    setBusy(true);
    try {
      const place =
        places.find((p) => p.kind === "zip" && p.zip === zip) ?? (await resolveCommittedPlace(zip));
      if (place) goToPlace(navigate, place);
      else onUnresolved?.(zip);
    } finally {
      setBusy(false);
    }
  };

  const commitTerm = async (raw: string) => {
    const v = raw.trim();
    if (looksLikeZip(v) && v.length !== 5) {
      setError("Enter a valid 5-digit ZIP code, or a company or city name.");
      return;
    }
    if (!v) return;
    if (/^\d{5}$/.test(v)) {
      await commitZip(v);
      return;
    }
    const shown = places.find((p) => suggestionText(p) === v || p.label === v);
    if (shown) {
      commitPlace(shown);
      return;
    }
    setBusy(true);
    try {
      const highlighted = active >= 0 ? places[active] : undefined;
      if (highlighted) {
        commitPlace(highlighted);
        return;
      }
      const place = await resolveCommittedPlace(v);
      if (place) {
        commitPlace(place);
        return;
      }
      rememberSearch(v);
      onUnresolved?.(v);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void commitTerm(text);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, suggestionCount - 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
      return;
    }
    if (e.key === "Enter" && active >= 0 && !/^\d{5}$/.test(text.trim())) {
      e.preventDefault();
      const picked = places[active];
      if (picked) commitPlace(picked);
    }
  };

  return (
    <form ref={boxRef} onSubmit={submit} noValidate className="relative z-20 isolate w-full">
      <div
        className={cn(
          "zip-entry flex min-h-12 w-full min-w-0 flex-col overflow-hidden rounded-sm border border-primary/30 bg-card shadow-[0_8px_24px_color-mix(in_oklab,var(--color-foreground)_10%,transparent)] ring-1 ring-primary/15 sm:h-12 sm:flex-row sm:items-stretch",
          zipReady && "is-valid",
          tickSettled && "is-settled",
        )}
      >
        <div className="relative flex min-w-0 flex-1 items-center gap-2 px-3">
          <LocationDotIcon className="shrink-0 text-primary" />
          <label htmlFor={id} className="sr-only">
            {placeholder}
          </label>
          <Input
            id={id}
            className="h-12 border-0 bg-transparent px-0 pr-8 text-base shadow-none focus-visible:ring-0"
            maxLength={60}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            role="combobox"
            aria-expanded={open && places.length > 0}
            aria-controls={`${id}-suggestions`}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${id}-suggestions-option-${active}` : undefined}
            autoComplete="off"
          />
          <svg
            className="zip-entry__check"
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M4.5 12.8l4.6 4.6L19.5 6.9"
              pathLength="1"
              onAnimationEnd={() => setTickSettled(true)}
            />
          </svg>
          <span className="sr-only" aria-live="polite">
            {zipReady ? "ZIP code accepted." : ""}
          </span>
        </div>
        <Button type="submit" size="default" className="h-12 w-full shrink-0 rounded-none px-5 sm:w-auto sm:px-7" disabled={busy}>
          <Search /> {actionLabel}
        </Button>
      </div>
      <SearchSuggestions
        id={`${id}-suggestions`}
        open={open}
        places={places}
        active={active}
        total={places.reduce((n, p) => n + p.count, 0)}
        onHover={setActive}
        onPick={(value) => {
          const match = places.find((p) => p.label === value);
          if (match) commitPlace(match);
          else void commitTerm(value);
        }}
        onViewAll={() => void commitTerm(text)}
      />
      {error && (
        <p id={`${id}-error`} className="mt-3 text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** Search on one side of a city/state page, listings on the other (same layout every city). */
export function PlaceDirectoryTools({
  searchId,
  initialText,
  chips,
  clearHref,
  map,
}: {
  searchId: string;
  initialText: string;
  chips: FilterChip[];
  clearHref?: string;
  map: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <LocationFilters chips={chips} {...(clearHref ? { clearHref } : {})} />
      <DirectorySearchBar id={searchId} initialText={initialText} />
      {map}
    </div>
  );
}

/** Centered search inside a hero (or any band that already has a container). */
export function DirectorySearchHeroSlot({
  id,
  initialText = "",
}: {
  id: string;
  initialText?: string;
}) {
  return (
    <div className="mx-auto mt-8 w-full text-left">
      <DirectorySearchBar id={id} initialText={initialText} />
    </div>
  );
}

/** Search strip under a hero, aligned to the same container as the page body. */
export function DirectorySearchBand({
  id,
  initialText = "",
}: {
  id: string;
  initialText?: string;
}) {
  return (
    <section className="relative z-10 -mt-8">
      <div className="site-container">
        <div className="mx-auto w-full max-w-3xl">
          <DirectorySearchBar id={id} initialText={initialText} />
        </div>
      </div>
    </section>
  );
}
