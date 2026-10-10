import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/site/primitives";
import { StateShapeIcon } from "@/components/site/state-shape-icon";
import {
  FEATURED_STATES,
  GUIDE_PAGES,
  MATERIALS_COLUMNS,
  PROJECT_PAGES,
  QUICK_STEPS,
  REQUEST_BRIEF,
  REVIEWS,
  SITE_FLAGS,
  SIZE_PAGES,
  faqs,
} from "@/lib/site-data";

export function QuickStepCards() {
  return (
    <section className="border-b bg-card py-10" aria-label="Three planning steps">
      <div className="site-container grid gap-4 md:grid-cols-3">
        {QUICK_STEPS.map(([number, title, copy]) => (
          <article key={number} className="edge-card rounded-sm border bg-secondary p-6">
            <span className="inline-flex h-10 min-w-10 items-center justify-center rounded-sm bg-primary px-2 text-sm font-extrabold text-primary-foreground">
              {number}
            </span>
            <h2 className="mt-5 font-display text-xl font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function RequestBriefCard() {
  return (
    <aside className="rounded-sm border bg-secondary p-6 card-shadow">
      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-primary">Your request brief</p>
      <h3 className="mt-3 font-display text-2xl font-semibold">Have these ready</h3>
      <ul className="mt-5 space-y-4">
        {REQUEST_BRIEF.map(([title, copy]) => (
          <li key={title}>
            <p className="font-bold">{title}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{copy}</p>
          </li>
        ))}
      </ul>
    </aside>
  );
}

export function MaterialsBand() {
  return (
    <section className="section-space bg-secondary">
      <div className="site-container">
        <SectionHeading
          eyebrow="Materials"
          title="Know the load before it goes in"
          copy="Describe what you have. Ask about heavy or mixed debris. Keep restricted items out of the box."
        />
        <div className="grid gap-5 md:grid-cols-3">
          {MATERIALS_COLUMNS.map((col) => (
            <article key={col.title} className="edge-card rounded-sm border bg-card p-6">
              <h3 className="font-display text-xl font-semibold">{col.title}</h3>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{col.copy}</p>
            </article>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-4 text-sm font-bold">
          <a href="/guides/materials" className="text-primary">
            Materials guide →
          </a>
          <a href="/prohibited-materials" className="text-primary">
            Prohibited materials →
          </a>
        </div>
      </div>
    </section>
  );
}

export function FeaturedProjectRow() {
  const featured = PROJECT_PAGES.slice(0, 3);
  const rest = PROJECT_PAGES.slice(3);
  return (
    <section className="section-space bg-secondary">
      <div className="site-container">
        <SectionHeading
          eyebrow="Services"
          title="Every project leaves a different pile"
          copy="Household clutter, renovation debris, roofing, and construction material raise different questions about volume, weight, and disposal. Pick the service closest to the job, then request a quote."
        />
        <div className="grid gap-5 lg:grid-cols-3">
          {featured.map((project) => (
            <a
              key={project.slug}
              href={`/services/${project.slug}`}
              className="rise-in group overflow-hidden rounded-sm border bg-card card-shadow"
            >
              <div className="overflow-hidden">
                <img
                  src={project.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="photo-pan aspect-[16/10] w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                />
              </div>
              <div className="flex items-center justify-between gap-3 p-5">
                <div>
                  <h3 className="font-display text-xl font-semibold">{project.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{project.blurb}</p>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-primary transition-transform group-hover:translate-x-1" />
              </div>
            </a>
          ))}
        </div>
        <p className="mt-8 text-sm font-bold text-muted-foreground">More ways to plan the load</p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {rest.map((project) => (
            <a key={project.slug} href={`/services/${project.slug}`} className="text-sm font-bold text-primary">
              {project.title} →
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FeaturedStatesBand() {
  return (
    <section className="section-space bg-secondary">
      <div className="site-container">
        <SectionHeading
          eyebrow="Locations"
          title="Find your area. Confirm your address."
          copy="Every listed city has a page of providers. A city page is not a promise of service. Bring a street address or ZIP so a listed provider can confirm the container."
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURED_STATES.map((state) => (
            <article key={state.slug} className="rise-in overflow-hidden rounded-sm border border-t-4 border-t-primary bg-card">
              <div className="flex items-start justify-between gap-3 p-5 pb-2">
                <a href={`/dumpster-rental/${state.slug}`} className="inline-flex items-center gap-3 font-display text-xl font-semibold hover:text-primary">
                  <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-sm bg-foreground px-1.5 text-xs font-extrabold text-background">
                    {state.code}
                  </span>
                  {state.name}
                </a>
                <StateShapeIcon code={state.code} className="h-14 w-16 text-primary/80" />
              </div>
              <ul className="px-5 pb-4 text-sm">
                {state.cities.map((city) => (
                  <li key={city.slug} className="border-b border-border/70">
                    <a href={`/dumpster-rental/${state.slug}/${city.slug}`} className="flex items-center justify-between py-2.5 hover:text-primary">
                      {city.name}
                      <ChevronRight className="h-4 w-4 text-primary" aria-hidden="true" />
                    </a>
                  </li>
                ))}
                <li>
                  <a href={`/dumpster-rental/${state.slug}`} className="flex items-center justify-between py-2.5 font-bold hover:text-primary">
                    All cities in {state.name}
                    <ChevronRight className="h-4 w-4 text-primary" aria-hidden="true" />
                  </a>
                </li>
              </ul>
            </article>
          ))}
        </div>
        <Button asChild variant="link" className="mt-6 h-auto p-0">
          <Link to="/dumpster-rental">
            Browse all locations <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}

export function ReviewsBand() {
  if (!SITE_FLAGS.showReviews || REVIEWS.length === 0) return null;
  return (
    <section className="section-space">
      <div className="site-container">
        <SectionHeading eyebrow="Reviews" title="What customers say" copy="Real quotes only — this block stays hidden until reviews are provided." />
        <div className="grid gap-5 md:grid-cols-3">
          {REVIEWS.map((review) => (
            <article key={review.name} className="rounded-sm border bg-card p-6">
              <p className="text-sm leading-6 text-muted-foreground">“{review.quote}”</p>
              <p className="mt-4 text-sm font-bold">{review.name}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SizeCompareDisclosure() {
  return (
    <details className="mt-10 rounded-sm border bg-card p-5">
      <summary className="cursor-pointer font-display text-xl font-semibold">Compare dimensions</summary>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        These length × width × height figures are planning examples. Confirm the container and any
        weight limit with the listed provider.
      </p>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 pr-4">Size</th>
              <th className="py-2 pr-4">Typical use</th>
              <th className="py-2 pr-4">L × W × H</th>
              <th className="py-2">Pickup loads</th>
            </tr>
          </thead>
          <tbody>
            {SIZE_PAGES.map((size) => (
              <tr key={size.slug} className="border-b">
                <td className="py-3 pr-4 font-bold">
                  <a href={`/dumpster-sizes/${size.slug}`} className="hover:text-primary">
                    {size.yards} yard
                  </a>
                </td>
                <td className="py-3 pr-4 text-muted-foreground">{size.useCase}</td>
                <td className="py-3 pr-4 text-muted-foreground">
                  {size.length} × {size.width} × {size.height}
                </td>
                <td className="py-3 text-muted-foreground">≈ {size.pickupLoads}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function FaqJsonLd() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />;
}

export function GuidesPreview() {
  return (
    <section className="section-space">
      <div className="site-container">
        <SectionHeading
          eyebrow="Guides"
          title="Plan the load before you request"
          copy="Short, original explainers — not a price list, and not copied from another site."
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GUIDE_PAGES.map((guide) => (
            <li key={guide.slug}>
              <a href={guide.href} className="edge-card block h-full rounded-sm border bg-card p-5 hover:border-primary">
                <h3 className="font-display text-lg font-semibold">{guide.navTitle}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{guide.blurb}</p>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
