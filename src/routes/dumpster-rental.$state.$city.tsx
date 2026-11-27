import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { DirectorySplit, QuoteBand } from "@/components/site/primitives";
import { GUIDE_PAGES } from "@/lib/site-data";
import { PlaceDirectoryTools } from "@/components/site/directory-search-bar";
import { PlaceMap } from "@/components/site/place-map";
import { SearchResults } from "@/components/site/search-results";
import { SiteCrumbs } from "@/components/site/page-guide";
import { useDirectorySearch } from "@/lib/directory";
import { loadCityLocation } from "@/lib/directory.server";
import { asZipcode, filterChips } from "@/lib/place-path";
import { rememberSearch } from "@/lib/zip-memory";

export const Route = createFileRoute("/dumpster-rental/$state/$city")({
  validateSearch: (search: Record<string, unknown>): { zipcode?: number } => {
    const zipcode = asZipcode(search["zipcode"]);
    return zipcode ? { zipcode: Number(zipcode) } : {};
  },
  loaderDeps: ({ search }) => ({ zipcode: search.zipcode ?? 0 }),
  loader: async ({ params, location }) => {
    const zipcode = asZipcode((location.search as { zipcode?: string }).zipcode);
    const data = await loadCityLocation({
      data: { state: params.state, city: params.city, zipcode },
    });
    if (!data) throw notFound();
    if (data.canonical) {
      throw redirect({
        to: "/dumpster-rental/$state/$city",
        params: { state: data.state.slug, city: data.city.slug },
        search: data.zipcode ? { zipcode: Number(data.zipcode) } : {},
      });
    }
    return data;
  },
  head: ({ loaderData }) => {
    const city = loaderData?.city.name ?? "Your City";
    const state = loaderData?.state.name ?? "";
    const zip = loaderData?.zipcode;
    const where = zip ? `${zip}, ${city}` : `${city}, ${state}`;
    return {
      meta: [
        { title: `Dumpster Rental in ${where} — Yard Relay` },
        {
          name: "description",
          content: `Browse dumpster listings and request a quote in ${where}.`,
        },
        { property: "og:title", content: `Dumpster Requests in ${where}` },
        {
          property: "og:description",
          content: "View provider listings and submit a free local request.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: Page,
});

function Page() {
  const data = Route.useLoaderData();
  const term = data.zipcode || data.city.name;
  const box = data.zipcode || `${data.city.name}, ${data.state.code}`;
  const { results, loading, truncated, queryKind } = useDirectorySearch(
    term,
    "",
    data.initial,
  );
  const chips = filterChips({
    stateName: data.state.name,
    stateSlug: data.state.slug,
    cityName: data.city.name,
    citySlug: data.city.slug,
    ...(data.zipcode ? { zipcode: data.zipcode } : {}),
  });
  const clearZip = data.zipcode ? `/dumpster-rental/${data.state.slug}/${data.city.slug}` : "";
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs
            items={[
              { href: "/", label: "Home" },
              { href: "/dumpster-rental", label: "Locations" },
              { href: `/dumpster-rental/${data.state.slug}`, label: data.state.name },
              { label: data.zipcode || data.city.name },
            ]}
          />
        </div>
      </section>
      <section className="border-b bg-card">
        <div className="site-container px-6 py-6 sm:px-8 lg:px-10">
          <p className="mb-3 inline-flex items-center gap-3 text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
            <span className="gold-dash" aria-hidden="true" />
            {data.city.name}, {data.state.code}
          </p>
          <h1 className="font-display text-3xl font-semibold leading-tight break-words sm:text-4xl">
            {data.zipcode
              ? `Providers near ${data.zipcode}`
              : `Dumpster requests in ${data.city.name}`}
          </h1>
          <p className="mt-4 max-w-xl text-muted-foreground">
            Enter a ZIP to keep that filter in the URL, then request a quote for the size you need.
          </p>
        </div>
      </section>
      <section className="bg-card pt-5 pb-10 sm:pt-6 sm:pb-12">
        <DirectorySplit
          sidebarFirst
          sidebar={
            <PlaceDirectoryTools
              searchId="city-listings-search"
              initialText={box}
              chips={chips}
              {...(clearZip ? { clearHref: clearZip } : {})}
              map={
                <PlaceMap
                  query={
                    data.zipcode
                      ? `${data.zipcode}`
                      : `${data.city.name}, ${data.state.code}`
                  }
                  zoom={data.zipcode ? 13 : 12}
                />
              }
            />
          }
        >
          <SearchResults
            results={results}
            queryKind={queryKind}
            query={term}
            loading={loading}
            truncated={truncated}
            size=""
            onClearSize={() => undefined}
            listCompanies
          />
        </DirectorySplit>
      </section>
      <section className="section-space bg-secondary">
        <div className="site-container">
          <h2 className="font-display text-2xl font-semibold">Guides for planning in {data.city.name}</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            These are Yard Relay planning notes, not a city rulebook. Confirm materials, weight, and placement with the provider.
          </p>
          <ul className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {GUIDE_PAGES.map((guide) => (
              <li key={guide.slug}>
                <a href={guide.href} className="flex items-center justify-between rounded-sm border bg-card p-4 font-extrabold hover:border-primary">
                  {guide.navTitle}
                  <ArrowRight className="h-4 w-4 text-primary" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {data.cities && data.cities.length > 0 ? (
        <section className="section-space">
          <div className="site-container">
            <h2 className="font-display text-2xl font-semibold">Cities in {data.state.name}</h2>
            <ul className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.cities.map((city) => (
                <li key={city.slug}>
                  <a
                    href={`/dumpster-rental/${data.state.slug}/${city.slug}`}
                    className="flex items-center justify-between rounded-sm border bg-card p-4 hover:border-primary"
                    onClick={() => rememberSearch(`${city.name}, ${data.state.name}`)}
                  >
                    <span>
                      <span className="block font-extrabold">{city.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {city.listingCount} {city.listingCount === 1 ? "company" : "companies"}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-primary" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      <QuoteBand />
    </>
  );
}
