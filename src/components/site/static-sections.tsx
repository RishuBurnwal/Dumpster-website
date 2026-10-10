import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteCrumbs, type Crumb } from "@/components/site/page-guide";
import { SUPPORT_PHONE_LABEL, SUPPORT_PHONE_TEL } from "@/lib/site-data";

/**
 * Hero used by the static pages: breadcrumb strip, headline and lead on the left, one of our own
 * roll-off photos on the right. Same arrangement as the reference pages' hero with an aside object.
 */
export function PhotoHero({
  crumbs,
  eyebrow,
  title,
  lead,
  image,
  alt,
  actions = true,
}: {
  crumbs: Crumb[];
  eyebrow: string;
  title: string;
  lead: ReactNode;
  image: string;
  alt: string;
  actions?: boolean;
}) {
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs items={crumbs} />
        </div>
      </section>
      <section className="banner-surface border-b">
        <div className="site-container grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.15fr_.85fr] lg:gap-14">
          <div className="hero-copy rise-in">
            <p className="mb-4 inline-flex items-center gap-3 text-sm font-extrabold uppercase tracking-wide text-primary">
              <span className="gold-dash" aria-hidden="true" />
              {eyebrow}
            </p>
            <h1 className="max-w-3xl text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
            <div className="mt-5 max-w-2xl text-lg leading-8 text-muted-foreground">{lead}</div>
            {actions ? (
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild size="lg" className="cta-glow">
                  <Link to="/quote" search={{ company: "" }}>
                    Get a free quote <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href={`tel:${SUPPORT_PHONE_TEL}`}>
                    <Phone aria-hidden="true" /> Call {SUPPORT_PHONE_LABEL}
                  </a>
                </Button>
              </div>
            ) : null}
          </div>
          <div className="rise-in hero-float overflow-hidden rounded-sm border card-shadow">
            <img
              src={image}
              alt={alt}
              loading="eager"
              decoding="async"
              draggable={false}
              className="photo-pan aspect-[4/3] w-full object-cover"
            />
          </div>
        </div>
      </section>
    </>
  );
}

const PLAN = [
  ["Describe the job", "Share the ZIP, the project, the kind of debris, and a rough amount."],
  ["Check the constraints", "Mention size doubts, where the box would sit, heavy items, and any local rules."],
  ["Send the request", "A listed provider confirms what is available for your address, the cost, and what happens next."],
] as const;

/** Three numbered checkpoints, the "call plan" band of the reference, reworded for a request flow. */
export function RequestPlan({
  title = "A clear request gets the details moving.",
  copy = "Bring the job address and a short description of the debris. The provider uses it to confirm the container, placement, terms, and current price before anything is scheduled.",
}: {
  title?: string;
  copy?: string;
}) {
  return (
    <section className="section-space bg-secondary">
      <div className="site-container">
        <div className="max-w-2xl">
          <p className="mb-3 inline-flex items-center gap-3 text-sm font-extrabold uppercase tracking-wide text-primary">
            <span className="gold-dash" aria-hidden="true" />
            The request plan / 03 checkpoints
          </p>
          <h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
          <p className="mt-4 text-lg leading-8 text-muted-foreground">{copy}</p>
          <Button asChild className="mt-6">
            <Link to="/quote" search={{ company: "" }}>
              Start your request <ArrowRight />
            </Link>
          </Button>
        </div>
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {PLAN.map(([heading, text], index) => (
            <li
              key={heading}
              className="rise-in edge-card rounded-sm border bg-card p-6 card-shadow"
              style={{ animationDelay: `${index * 120}ms` }}
            >
              <span className="font-display text-4xl font-semibold text-primary">{index + 1}</span>
              <h3 className="mt-3 text-lg font-extrabold">{heading}</h3>
              <p className="mt-2 leading-7 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export type LegalSection = { id: string; title: string; body: ReactNode };

/**
 * Legal and policy layout from the reference: hero, an "On this page" index, then numbered or
 * titled sections that the index links to.
 */
export function LegalDocument({
  crumbs,
  title,
  lead,
  updated,
  numbered = false,
  sections,
  children,
}: {
  crumbs: Crumb[];
  title: string;
  lead: string;
  updated?: string;
  numbered?: boolean;
  sections: LegalSection[];
  children?: ReactNode;
}) {
  return (
    <>
      <section className="border-b bg-card py-3">
        <div className="site-container">
          <SiteCrumbs items={crumbs} />
        </div>
      </section>
      <section className="banner-surface border-b">
        <div className="hero-copy site-container rise-in py-14 sm:py-20">
          <p className="mb-4 inline-flex items-center gap-3 text-sm font-extrabold uppercase tracking-wide text-primary">
            <span className="gold-dash" aria-hidden="true" />
            Legal
          </p>
          <h1 className="max-w-4xl text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-muted-foreground">{lead}</p>
          {updated ? <p className="mt-4 text-sm font-bold text-muted-foreground">Last updated: {updated}</p> : null}
        </div>
      </section>
      <section className="section-space">
        <div className="site-container grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="h-fit rounded-sm border bg-card p-5 lg:sticky lg:top-24">
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">On this page</p>
            <ol className="mt-3 space-y-2 text-sm font-bold">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="block leading-5 transition-colors hover:text-primary">
                    {numbered ? `${index + 1}. ` : ""}
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
            <Link to="/quote" search={{ company: "" }} className="mt-6 inline-block text-sm font-bold text-primary">
              Request a quote →
            </Link>
          </aside>
          <article className="min-w-0 max-w-3xl space-y-10 leading-8 text-muted-foreground [&_a]:font-bold [&_a]:text-primary [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:mt-3 [&_ul]:space-y-2">
            {children}
            {sections.map((section, index) => (
              <section key={section.id} id={section.id} className="scroll-mt-28">
                <h2 className="text-2xl font-extrabold text-foreground">
                  {numbered ? `${index + 1}. ` : ""}
                  {section.title}
                </h2>
                <div className="mt-4 space-y-4">{section.body}</div>
              </section>
            ))}
          </article>
        </div>
      </section>
    </>
  );
}

/** One or more short paragraphs, so section bodies stay compact in the page files. */
export function Paras({ items }: { items: string[] }) {
  return (
    <>
      {items.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </>
  );
}

/** A bullet list for legal and policy sections. */
export function Bullets({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}

/** "What to have ready" list used on contact and the closing bands. */
export function ReadyList({ title = "What to have ready", items }: { title?: string; items: string[] }) {
  return (
    <div className="rounded-sm border bg-card p-6 card-shadow">
      <h3 className="text-lg font-extrabold">{title}</h3>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-3 font-bold">
            <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
