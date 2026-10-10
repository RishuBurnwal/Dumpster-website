// @ts-nocheck — routeTree.gen.ts is rebuilt on `vite build`.
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { StateShapeIcon } from "@/components/site/state-shape-icon";
import { QuoteBand } from "@/components/site/primitives";
import { DirectorySearchBar } from "@/components/site/directory-search-bar";
import { SiteCrumbs } from "@/components/site/page-guide";
import { loadDirectoryStates } from "@/lib/directory.server";

export const Route = createFileRoute("/dumpster-rental/")({
  loader: () => loadDirectoryStates(),
  head: () => ({
    meta: [
      { title: "Dumpster Rental Directory by State — Yard Relay" },
      {
        name: "description",
        content: "Browse local dumpster provider directory pages by state and city.",
      },
      { property: "og:title", content: "Dumpster Rental Directory by State — Yard Relay" },
      {
        property: "og:description",
        content: "Explore dumpster request directory pages by location.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const states = Route.useLoaderData();
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs items={[{ href: "/", label: "Home" }, { label: "Locations" }]} />
        </div>
      </section>
      <section className="hero-surface border-b">
        <div className="site-container flex min-h-[22rem] flex-col items-center justify-center pb-14 pt-28 text-center">
          <p className="mb-4 text-xs font-extrabold uppercase tracking-[0.18em] text-white/90">
            Locations
          </p>
          <h1 className="max-w-4xl text-3xl font-extrabold leading-tight text-white drop-shadow sm:text-5xl">
            Browse dumpster listings by state
          </h1>
          <p className="mt-5 max-w-2xl text-white/90">
            Search a ZIP, city, or state. The address bar keeps the filter you used.
          </p>
          <div className="mx-auto mt-8 w-full max-w-3xl">
            <DirectorySearchBar id="locations-search" />
          </div>
        </div>
      </section>
      <section className="section-space">
        <div className="site-container grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {states.map((s) => (
            <a
              key={s.slug}
              href={`/dumpster-rental/${s.slug}`}
              className="group flex items-center gap-4 rounded-xl border bg-card p-5 card-shadow transition-colors hover:border-primary"
            >
              <span className="inline-flex h-14 w-16 shrink-0 items-center justify-center text-primary">
                <StateShapeIcon code={s.code} className="h-14 w-16" />
              </span>
              <span className="min-w-0 flex-1">
                <h2 className="inline-flex items-center gap-2 text-xl font-extrabold">
                  <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-sm bg-foreground px-1 text-xs text-background">
                    {s.code}
                  </span>
                  {s.name}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {s.cityCount} cities · {s.listingCount} listed companies
                </p>
                <span className="mt-3 flex items-center gap-2 text-sm font-bold text-primary">
                  Browse state <ArrowRight className="h-4 w-4" />
                </span>
              </span>
            </a>
          ))}
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
