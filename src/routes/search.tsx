// /search was a separate page with its own hero and its own copy of the results markup. The owner
// asked for the search to live on the home page, so this route no longer renders a page of its own:
// it forwards into the home experience and carries the query across.
//
// The route is kept rather than deleted so links already shared, bookmarked, or indexed keep working
// instead of 404-ing, and the query survives the hop via the same session storage the home page reads.
import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>) => ({
    // The router parses search values as JSON, so `?q=78701` arrives as the NUMBER 78701, not the
    // string "78701". A plain `typeof === "string"` check therefore threw away every numeric ZIP --
    // exactly the reported "search is not working based on the pincode" fault. Coerce instead.
    zip: asText(search["zip"]),
    size: asText(search["size"]),
    // `q` is the single search box: a ZIP or a company/city name. `zip` is kept so existing links
    // (the old homepage form, company pages) keep working unchanged.
    q: asText(search["q"]),
  }),
  head: () => ({
    meta: [
      { title: "Search Local Dumpster Companies — Yard Relay" },
      {
        name: "description",
        content:
          "Search dumpster providers by ZIP code, company name, or city, and filter by dumpster size.",
      },
      { property: "og:title", content: "Search Local Dumpster Companies — Yard Relay" },
      {
        property: "og:description",
        content: "Find and compare local dumpster providers by ZIP code, name, or city.",
      },
      { property: "og:type", content: "website" },
      // A redirect target should not also be indexed as its own page.
      { name: "robots", content: "noindex, follow" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SearchRedirect,
});

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value : "";
}

function SearchRedirect() {
  const current = Route.useSearch();

  useEffect(() => {
    // src/server.ts already answers /search with a 308 to the home page, so this only runs if the
    // server entry was bypassed. Hand the query over in the URL, which the home page reads on mount.
    const params = new URLSearchParams();
    if (current.q) params.set("q", current.q);
    if (current.zip) params.set("zip", current.zip);
    if (current.size) params.set("size", current.size);
    window.location.replace("/" + (params.toString() ? "?" + params.toString() : ""));
  }, [current.q, current.zip, current.size]);

  // Shown for the instant before the redirect runs. It is deliberately minimal: this route has no
  // content of its own any more.
  return (
    <section className="section-space">
      <div className="site-container text-center">
        <p className="text-muted-foreground">Taking you to the search…</p>
      </div>
    </section>
  );
}
