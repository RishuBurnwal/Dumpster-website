import { Link } from "@tanstack/react-router";
import { Check, CircleHelp, X } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { QuoteBand, SizeCompareBoard } from "@/components/site/primitives";
import { PhotoHero } from "@/components/site/static-sections";
import { faqs, GUIDE_PAGES, type GuidePage } from "@/lib/site-data";

const TONE = {
  ok: { Icon: Check, ring: "text-primary" },
  ask: { Icon: CircleHelp, ring: "text-primary" },
  no: { Icon: X, ring: "text-destructive" },
} as const;

export function GuideArticle({ page }: { page: GuidePage }) {
  const related = GUIDE_PAGES.filter((item) => item.slug !== page.slug).slice(0, 4);
  const pageFaqs = (page.faqKeys ?? [])
    .map((key) => faqs.find((item) => item.q.startsWith(key)))
    .filter((item): item is (typeof faqs)[number] => Boolean(item));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.title,
    description: page.blurb,
    author: { "@type": "Organization", name: "Yard Relay" },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <PhotoHero
        crumbs={[
          { href: "/", label: "Home" },
          { href: "/guides", label: "Guides" },
          { label: page.navTitle },
        ]}
        eyebrow="Guides"
        title={page.title}
        lead={<p>{page.blurb}</p>}
        image={page.image}
        alt={page.imageAlt}
      />
      <article className="section-space">
        <div className="site-container grid gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <aside className="h-fit rounded-sm border bg-card p-5 lg:sticky lg:top-24">
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">On this page</p>
            <ol className="mt-3 space-y-2 text-sm font-bold">
              {page.sections.map((section) => (
                <li key={section.heading}>
                  <a href={`#${slugify(section.heading)}`} className="hover:text-primary">
                    {section.heading}
                  </a>
                </li>
              ))}
              {(page.lists ?? []).map((list) => (
                <li key={list.title}>
                  <a href={`#${slugify(list.title)}`} className="hover:text-primary">
                    {list.title}
                  </a>
                </li>
              ))}
              <li>
                <a href="#how-soon-can-it-arrive" className="hover:text-primary">
                  How soon can it arrive?
                </a>
              </li>
            </ol>
            <Link to="/quote" search={{ company: "" }} className="mt-6 inline-block text-sm font-bold text-primary">
              Request a quote →
            </Link>
          </aside>
          <div>
            <div className="rise-in rounded-sm border bg-secondary p-5">
              <h2 className="text-lg font-extrabold">Practical takeaway</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
                {page.takeaways.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            {page.sections.map((section) => (
              <section key={section.heading} id={slugify(section.heading)} className="mt-10 scroll-mt-28">
                <h2 className="text-2xl font-extrabold">{section.heading}</h2>
                <p className="mt-4 leading-8 text-muted-foreground">{section.body}</p>
                {page.slug === "capacity" && section.heading === "Which size fits the job?" ? (
                  <div className="mt-6 max-w-2xl">
                    <SizeCompareBoard />
                  </div>
                ) : null}
              </section>
            ))}
            {(page.lists ?? []).map((list) => {
              const tone = TONE[list.tone ?? "ok"];
              return (
                <section key={list.title} id={slugify(list.title)} className="mt-10 scroll-mt-28">
                  <h2 className="text-2xl font-extrabold">{list.title}</h2>
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                    {list.items.map((item, index) => (
                      <li
                        key={item}
                        className="rise-in flex gap-3 rounded-sm border bg-card p-4 leading-7"
                        style={{ animationDelay: `${Math.min(index, 6) * 70}ms` }}
                      >
                        <tone.Icon className={`mt-1 h-5 w-5 shrink-0 ${tone.ring}`} aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            <p className="mt-10 text-sm text-muted-foreground">
              Rules vary by provider and city. Confirm accepted materials, weight, and placement with
              the listed company before you load.
            </p>
            <section className="mt-10 scroll-mt-28 rounded-sm border bg-card p-6" id="how-soon-can-it-arrive">
              <h2 className="text-2xl font-extrabold">How soon can it arrive?</h2>
              <p className="mt-4 leading-8 text-muted-foreground">
                Yard Relay does not dispatch a truck. After you send a request, a listed provider
                sets the delivery window, the rental days, and whether that date is open. Share a
                preferred day and say if the timing is flexible. The company that accepts the job
                confirms the arrival.
              </p>
            </section>
            {pageFaqs.length > 0 ? (
              <section className="mt-10">
                <h2 className="text-2xl font-extrabold">Common questions</h2>
                <Accordion type="single" collapsible className="mt-4 border-t">
                  {pageFaqs.map((item, index) => (
                    <AccordionItem key={item.q} value={`guide-faq-${index}`}>
                      <AccordionTrigger className="py-5 text-left text-base font-bold no-underline hover:no-underline">
                        {item.q}
                      </AccordionTrigger>
                      <AccordionContent className="max-w-3xl pb-5 text-base leading-7 text-muted-foreground">
                        {item.a}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
                <Link to="/faqs" className="mt-4 inline-block text-sm font-bold text-primary">
                  See all questions →
                </Link>
              </section>
            ) : null}
            <div className="mt-10 border-t pt-8">
              <h2 className="text-lg font-extrabold">Related guides</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {related.map((item) => (
                  <li key={item.slug}>
                    <a href={item.href} className="block rounded-sm border bg-card p-4 hover:border-primary">
                      <span className="font-bold">{item.navTitle}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">{item.blurb}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </article>
      <QuoteBand />
    </>
  );
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
