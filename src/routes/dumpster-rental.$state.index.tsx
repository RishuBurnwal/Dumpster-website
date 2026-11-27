// @ts-nocheck — routeTree.gen.ts is rebuilt on `vite build`.
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { DirectorySplit, QuoteBand, SizePreviewCard } from "@/components/site/primitives";
import { PlaceDirectoryTools } from "@/components/site/directory-search-bar";
import { PlaceMap } from "@/components/site/place-map";
import { SearchResults } from "@/components/site/search-results";
import { SiteCrumbs } from "@/components/site/page-guide";
import { useDirectorySearch } from "@/lib/directory";
import { loadStateLocation } from "@/lib/directory.server";
import { filterChips } from "@/lib/place-path";
import { SIZE_PAGES } from "@/lib/site-data";
import { rememberSearch } from "@/lib/zip-memory";

export const Route = createFileRoute("/dumpster-rental/$state/")({
  loader: async ({ params }) => {
    const data = await loadStateLocation({ data: { state: params.state } });
    if (!data) throw notFound();
    if (data.state.slug !== params.state) {
      throw redirect({ to: "/dumpster-rental/$state", params: { state: data.state.slug } });
    }
    return data;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `Dumpster Rental in ${loaderData?.state.name ?? "Your State"} — Yard Relay` },
      {
        name: "description",
        content: `Browse dumpster provider listings in ${loaderData?.state.name ?? "this state"}.`,
      },
      {
        property: "og:title",
        content: `Dumpster Rental in ${loaderData?.state.name ?? "Your State"}`,
      },
      {
        property: "og:description",
        content: "Search listed companies and request a local dumpster quote.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const { state, cities, initial } = Route.useLoaderData();
  const { results, loading, truncated, queryKind } = useDirectorySearch(state.name, "", initial);
  const chips = filterChips({ stateName: state.name, stateSlug: state.slug });
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs
            items={[
              { href: "/", label: "Home" },
              { href: "/dumpster-rental", label: "Locations" },
              { label: state.name },
            ]}
          />
        </div>
      </section>
      <section className="border-b bg-card">
        <div className="site-container px-6 py-6 sm:px-8 lg:px-10">
          <p className="mb-3 inline-flex items-center gap-3 text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
            <span className="gold-dash" aria-hidden="true" />
            {state.name}
          </p>
          <h1 className="font-display text-3xl font-semibold leading-tight break-words sm:text-4xl">
            Dumpster requests in {state.name}
          </h1>
          <p className="mt-4 max-w-xl text-muted-foreground">
            Search a {state.name} ZIP or city to open listed providers, then pick a size and send a
            quote request.
          </p>
        </div>
      </section>
      <section className="bg-card pt-5 pb-10 sm:pt-6 sm:pb-12">
        <DirectorySplit
          sidebarFirst
          sidebar={
            <PlaceDirectoryTools
              searchId="state-listings-search"
              initialText={state.name}
              chips={chips}
              map={<PlaceMap query={state.name} zoom={6} />}
            />
          }
        >
          <SearchResults
            results={results}
            queryKind={queryKind}
            query={state.name}
            loading={loading}
            truncated={truncated}
            size=""
            listCompanies
          />
        </DirectorySplit>
      </section>
      <section className="section-space bg-secondary">
        <div className="site-container">
          <h2 className="font-display text-2xl font-semibold">Find a city in {state.name}</h2>
          <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4">
            {cities.map((c) => (
              <a
                className="flex items-center justify-between rounded-lg border bg-card p-5 font-extrabold transition-colors hover:border-primary"
                key={c.slug}
                href={`/dumpster-rental/${state.slug}/${c.slug}`}
                onClick={() => rememberSearch(`${c.name}, ${state.name}`)}
              >
                <span>
                  {c.name}
                  <span className="mt-1 block text-sm font-normal text-muted-foreground">
                    {c.listingCount} {c.listingCount === 1 ? "company" : "companies"}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 text-primary" />
              </a>
            ))}
          </div>
        </div>
      </section>
      <section className="section-space">
        <div className="site-container">
          <h2 className="font-display text-2xl font-semibold">Pick a size for the load</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            These are planning sizes. The listed provider confirms what they can deliver at the
            address.
          </p>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {SIZE_PAGES.map((size) => (
              <SizePreviewCard key={size.slug} size={size} />
            ))}
          </div>
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
