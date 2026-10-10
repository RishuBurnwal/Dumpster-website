// @ts-nocheck — routeTree.gen.ts is rebuilt on `vite build`.
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { QuoteBand, SizeCompareBoard } from "@/components/site/primitives";
import { getSizePage, SIZE_PAGES } from "@/lib/site-data";
import { SiteCrumbs, ZipSizeSplit } from "@/components/site/page-guide";

export const Route = createFileRoute("/dumpster-sizes/$yards")({
  loader: ({ params }) => {
    const size = getSizePage(params.yards);
    if (!size) throw notFound();
    return size;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.title ?? "Dumpster size"} — Yard Relay` },
      { name: "description", content: loaderData?.blurb ?? "Compare dumpster sizes." },
      { property: "og:title", content: loaderData?.title ?? "Dumpster size" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const size = Route.useLoaderData();
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs
            items={[
              { href: "/", label: "Home" },
              { href: "/dumpster-sizes", label: "Sizes" },
              { label: size.title },
            ]}
          />
        </div>
      </section>
      <section className="hero-surface border-b">
        <div className="site-container py-16 pt-28 sm:py-24 sm:pt-32">
          <p className="mb-4 text-sm font-extrabold uppercase tracking-wide text-white/90">
            {size.yards} yard
          </p>
          <h1 className="max-w-4xl text-4xl font-extrabold text-white drop-shadow sm:text-5xl">
            {size.title}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/90">{size.blurb}</p>
        </div>
      </section>
      <ZipSizeSplit
        searchId={`size-${size.slug}-check`}
        title="Start with your ZIP code"
        copy="Enter a ZIP or city to compare listed providers, then request this size from a company that serves that area."
      />
      <section className="section-space">
        <div className="site-container grid items-center gap-10 lg:grid-cols-2">
          <img
            src={size.image}
            alt=""
            className="w-full rounded-xl border object-cover card-shadow rise-in"
          />
          <div>
            <h2 className="text-2xl font-extrabold">Request this size</h2>
            <ul className="mt-4 space-y-2 text-sm leading-6 text-muted-foreground">
              <li>Nominal volume: {size.yards} cubic yards</li>
              <li>
                Example dimensions: {size.length} × {size.width} × {size.height}
              </li>
              <li>Pickup-load analogy: about {size.pickupLoads} pickup-truck loads</li>
              <li>Typical projects: {size.useCase}</li>
            </ul>
            <p className="mt-4 leading-8 text-muted-foreground">
              These figures are planning examples. The listed companies confirm whether this volume
              fits your debris, driveway, and local rules. Choosing a size here carries it into the
              quote form.
            </p>
            <Button asChild size="lg" className="mt-6">
              <Link to="/quote" search={{ size: size.yards }}>
                Request a {size.yards}-yard quote
              </Link>
            </Button>
            <div className="mt-8 flex flex-wrap gap-2">
              {SIZE_PAGES.filter((s) => s.slug !== size.slug).map((s) => (
                <a
                  key={s.slug}
                  href={`/dumpster-sizes/${s.slug}`}
                  className="rounded-full border px-3 py-1 text-sm font-bold hover:border-primary hover:text-primary"
                >
                  {s.title}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="section-space bg-secondary">
        <div className="site-container">
          <h2 className="font-display text-2xl font-semibold">Compare size categories</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Bar length follows the nominal yard size. It is a visual comparison, not a price or a
            promise of the container you will receive.
          </p>
          <div className="mt-8 max-w-3xl">
            <SizeCompareBoard current={size.slug} />
          </div>
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
