import { createFileRoute } from "@tanstack/react-router";
import { QuoteBand, SectionHeading } from "@/components/site/primitives";
import { PhotoHero, RequestPlan } from "@/components/site/static-sections";
import { PROJECT_PAGES, SERVICE_SIZES } from "@/lib/site-data";

export const Route = createFileRoute("/services/")({
  head: () => ({
    meta: [
      { title: "Dumpster Services — Yard Relay" },
      {
        name: "description",
        content:
          "Browse dumpster services: residential cleanouts, renovation, roofing, yard waste, and more.",
      },
      { property: "og:title", content: "Dumpster Services — Yard Relay" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <PhotoHero
        crumbs={[{ href: "/", label: "Home" }, { label: "Services" }]}
        eyebrow="Services"
        title="Match the container to the work."
        lead={
          <p>
            A dumpster for a cleanout is a different decision from one for a roof, a renovation, or
            dense material. Start with your project, then send a request so a listed provider can
            confirm the container and the material rules for your address.
          </p>
        }
        image="/assets/images/hero-banner.jpg"
        alt="White roll-off truck carrying a steel dumpster"
      />
      <section className="section-space">
        <div className="site-container">
          <SectionHeading title="Choose a service" copy="Pick the job closest to yours. Each page explains what shapes the load and which sizes to ask about." />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {PROJECT_PAGES.map((service, index) => {
              const sizes = SERVICE_SIZES[service.slug] ?? [];
              return (
                <a
                  key={service.slug}
                  href={`/services/${service.slug}`}
                  className="rise-in edge-card group flex h-full flex-col overflow-hidden rounded-sm border bg-card card-shadow hover:border-primary"
                  style={{ animationDelay: `${Math.min(index, 5) * 80}ms` }}
                >
                  <div className="overflow-hidden">
                    <img
                      src={service.image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="photo-pan aspect-[16/10] w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="font-display text-xl font-semibold">{service.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{service.blurb}</p>
                    {sizes.length > 0 ? (
                      <div className="mt-auto pt-4">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
                          Sizes to ask about
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {sizes.map((size) => (
                            <span
                              key={size}
                              className="inline-flex h-7 items-center rounded-sm bg-secondary px-2.5 text-xs font-bold"
                            >
                              {size}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-auto pt-4 text-sm font-bold text-primary">Read what to know →</p>
                    )}
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>
      <RequestPlan />
      <QuoteBand />
    </>
  );
}
