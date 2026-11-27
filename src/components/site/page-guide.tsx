import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { DirectorySearchBar } from "@/components/site/directory-search-bar";
import { SIZE_PAGES } from "@/lib/site-data";
import { clearRememberedSearch, clearRememberedZip, readRememberedZip } from "@/lib/zip-memory";

export type Crumb = { href?: string; label: string };

export function SiteCrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className ? `text-sm ${className}` : "text-sm"}>
      <ol className="flex flex-wrap items-center gap-2 text-muted-foreground">
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`} className="inline-flex items-center gap-2">
            {i > 0 ? <span aria-hidden="true">/</span> : null}
            {item.href && i < items.length - 1 ? (
              <a href={item.href} className="underline-offset-4 hover:text-foreground hover:underline">
                {item.label}
              </a>
            ) : (
              <span className={i === items.length - 1 ? "font-bold text-foreground" : undefined}>
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * ZIP/city search on the left, size links on the right — the rentyourdumpster state/size band,
 * in Yard Relay theme. We do not list dollar prices (this site is a quote relay).
 */
export function ZipSizeSplit({
  searchId,
  initialText = "",
  eyebrow = "Location check",
  title,
  copy,
  heading = "h2",
  onUnresolved,
}: {
  searchId: string;
  initialText?: string;
  eyebrow?: string;
  title: string;
  copy: string;
  heading?: "h1" | "h2";
  onUnresolved?: (term: string) => void;
}) {
  const TitleTag = heading;
  const [remembered, setRemembered] = useState("");
  useEffect(() => {
    setRemembered(readRememberedZip());
  }, []);
  return (
    <div className="site-container grid min-w-0 items-start gap-10 border-y border-primary/20 bg-card px-6 py-10 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:px-10 lg:py-14">
      <div className="min-w-0">
        <p className="mb-3 inline-flex items-center gap-3 text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
          <span className="gold-dash" aria-hidden="true" />
          {eyebrow}
        </p>
        <TitleTag className="font-display text-3xl font-semibold leading-tight break-words sm:text-4xl">{title}</TitleTag>
        <p className="mt-4 max-w-xl text-muted-foreground">{copy}</p>
        <div className="mt-6 rounded-sm border bg-secondary p-4 sm:p-5">
          <p className="mb-2 text-sm font-extrabold">Your ZIP code or city</p>
          <DirectorySearchBar
            id={searchId}
            initialText={initialText}
            actionLabel="Check my area"
            placeholder="e.g. 79901 or El Paso"
            {...(onUnresolved ? { onUnresolved } : {})}
          />
          {remembered ? (
            <p className="mt-3 text-xs text-muted-foreground">
              We remember your ZIP on this device for 30 days.{" "}
              <button
                type="button"
                className="font-bold text-primary underline-offset-2 hover:underline"
                onClick={() => {
                  clearRememberedZip();
                  clearRememberedSearch();
                  setRemembered("");
                }}
              >
                Clear
              </button>
            </p>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">
              We can remember a 5-digit ZIP on this device for 30 days after you search.
            </p>
          )}
        </div>
      </div>
      <div className="min-w-0">
        <h3 className="font-display text-2xl font-semibold">Sizes to request</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Open a size page, then send a quote request. Providers confirm the container for your
          address.
        </p>
        <ul className="mt-5 divide-y border-y">
          {SIZE_PAGES.map((size) => (
            <li key={size.slug}>
              <a
                href={`/dumpster-sizes/${size.slug}`}
                className="flex items-center justify-between gap-4 py-3.5 text-sm font-bold hover:text-primary"
              >
                {size.yards}-yard dumpster
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
