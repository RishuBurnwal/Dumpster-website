import { createFileRoute } from "@tanstack/react-router";
import { QuoteBand, SectionHeading } from "@/components/site/primitives";
import { PhotoHero, RequestPlan } from "@/components/site/static-sections";
import { GUIDE_PAGES } from "@/lib/site-data";

export const Route = createFileRoute("/guides/")({
  head: () => ({
    meta: [
      { title: "Dumpster Planning Guides — Yard Relay" },
      {
        name: "description",
        content: "Original guides on materials, weight, permits, capacity, and how dumpster quotes work.",
      },
      { property: "og:title", content: "Dumpster Planning Guides — Yard Relay" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <PhotoHero
        crumbs={[{ href: "/", label: "Home" }, { label: "Guides" }]}
        eyebrow="Guides"
        title="Plan the load before you request a quote."
        lead={
          <p>
            Short explainers written for Yard Relay. Confirm materials, weight, and placement with
            the listed provider. We are a request service, not the rental company.
          </p>
        }
        image="/assets/images/dumpster-construction.jpg?v=3"
        alt="Roll-off dumpster loaded on a truck at a job site"
      />
      <section className="section-space">
        <div className="site-container">
          <SectionHeading title="Browse the guides" />
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {GUIDE_PAGES.map((guide, index) => (
              <li key={guide.slug} className="rise-in" style={{ animationDelay: `${index * 80}ms` }}>
                <a
                  href={guide.href}
                  className="edge-card group block h-full overflow-hidden rounded-sm border bg-card card-shadow hover:border-primary"
                >
                  <div className="overflow-hidden">
                    <img
                      src={guide.image}
                      alt={guide.imageAlt}
                      loading="lazy"
                      decoding="async"
                      className="photo-pan aspect-[16/9] w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                    />
                  </div>
                  <div className="p-6">
                    <h2 className="font-display text-xl font-semibold">{guide.navTitle}</h2>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">{guide.blurb}</p>
                    <p className="mt-4 text-sm font-bold text-primary">Read guide →</p>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <RequestPlan />
      <QuoteBand />
    </>
  );
}
