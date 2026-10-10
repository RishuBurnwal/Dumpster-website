// @ts-nocheck — routeTree.gen.ts is rebuilt on `vite build`.
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { QuoteBand, SizeCompareBoard } from "@/components/site/primitives";
import { getProjectPage, PROJECT_PAGES } from "@/lib/site-data";
import { SiteCrumbs, ZipSizeSplit } from "@/components/site/page-guide";

export const Route = createFileRoute("/services/$slug")({
  loader: ({ params }) => {
    const service = getProjectPage(params.slug);
    if (!service) throw notFound();
    return service;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.title ?? "Service"} — Yard Relay` },
      {
        name: "description",
        content: loaderData?.blurb ?? "Request a dumpster quote for this service.",
      },
      { property: "og:title", content: loaderData?.title ?? "Service" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const service = Route.useLoaderData();
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs
            items={[
              { href: "/", label: "Home" },
              { href: "/services", label: "Services" },
              { label: service.title },
            ]}
          />
        </div>
      </section>
      <section className="hero-surface border-b">
        <div className="site-container py-16 pt-28 sm:py-24 sm:pt-32">
          <p className="mb-4 text-sm font-extrabold uppercase tracking-wide text-white/90">
            Service
          </p>
          <h1 className="max-w-4xl text-4xl font-extrabold text-white drop-shadow sm:text-5xl">
            {service.title}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/90">{service.blurb}</p>
        </div>
      </section>
      <ZipSizeSplit
        searchId="service-search"
        title="Check the ZIP for this job"
        copy="Search a ZIP or city so listed providers in that area can quote this type of work."
      />
      <section className="section-space">
        <div className="site-container grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-3">
            <h2 className="font-display text-2xl font-semibold">What shapes the load</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              These three details decide the container more than the job title. A provider still confirms the fit.
            </p>
          </div>
          {[
            ["Volume", "How much space the debris takes, not how heavy it feels."],
            ["Material", "Shingles, concrete, and dirt often need a different box than household junk."],
            ["Access", "Driveway width, overhead wires, and the surface the truck has to cross."],
          ].map(([title, copy]) => (
            <article key={title} className="rise-in rounded-sm border bg-card p-5">
              <h3 className="font-extrabold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="section-space bg-secondary">
        <div className="site-container">
          <h2 className="font-display text-2xl font-semibold">Size choices for this job</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Longer bars are larger nominal sizes. Open one to request that size. Nothing here is marked as the container you are viewing.
          </p>
          <div className="mt-8 max-w-3xl">
            <SizeCompareBoard />
          </div>
        </div>
      </section>
      <section className="section-space">
        <div className="site-container grid items-center gap-10 lg:grid-cols-2">
          <img
            src={service.image}
            alt=""
            className="w-full rounded-xl border object-cover card-shadow rise-in"
          />
          <div className="rise-in">
            <h2 className="text-2xl font-extrabold">Tell a provider about this job</h2>
            <p className="mt-4 leading-8 text-muted-foreground">
              Search your ZIP so the request is tied to listed companies in that area, or open the
              quote form with this service already in mind.
            </p>
            <Button asChild size="lg" className="mt-6">
              <Link to="/quote">Request a quote</Link>
            </Button>
            <div className="mt-8 flex flex-wrap gap-2">
              {PROJECT_PAGES.filter((p) => p.slug !== service.slug).map((p) => (
                <a
                  key={p.slug}
                  href={`/services/${p.slug}`}
                  className="rounded-full border px-3 py-1 text-sm font-bold hover:border-primary hover:text-primary"
                >
                  {p.title}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
