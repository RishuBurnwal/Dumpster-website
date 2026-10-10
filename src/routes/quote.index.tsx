// @ts-nocheck — routeTree.gen.ts is rebuilt on `vite build`.
import { createFileRoute } from "@tanstack/react-router";
import { QuoteForm } from "@/components/site/forms";
import { Hero } from "@/components/site/primitives";
import { useEffect, useState } from "react";
import { findListingBySlug, type Listing } from "@/lib/directory";
import { getProjectPage } from "@/lib/site-data";

export const Route = createFileRoute("/quote/")({
  // Both keys are OPTIONAL. A required `size` would force every existing `<Link to="/quote">` -- the
  // header button, the search results, the business pages -- to invent one, and a missing size is the
  // normal case: only a yardage chip on a company card carries one.
  validateSearch: (
    search: Record<string, unknown>,
  ): { company?: string; size?: string; zip?: string; service?: string } => {
    const out: { company?: string; size?: string; zip?: string; service?: string } = {};
    if (typeof search["company"] === "string" && search["company"]) out.company = search["company"];
    if (typeof search["size"] === "string" && search["size"]) out.size = search["size"];
    if (typeof search["zip"] === "string" && search["zip"]) out.zip = search["zip"];
    if (typeof search["service"] === "string" && search["service"]) out.service = search["service"];
    return out;
  },
  head: () => ({
    meta: [
      { title: "Request a Free Dumpster Quote — Yard Relay" },
      {
        name: "description",
        content:
          "Submit a free dumpster quote request with no payment details; an account is optional.",
      },
      { property: "og:title", content: "Request a Free Dumpster Quote — Yard Relay" },
      {
        property: "og:description",
        content: "Tell us about your project and request a local dumpster quote.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QuotePage,
});

function QuotePage() {
  const { company: slug, size: initialSize, zip: initialZip, service } = Route.useSearch();
  const mappedProject = service ? getProjectPage(service)?.quoteProject : undefined;
  const [company, setCompany] = useState<Listing | null>(null);
  useEffect(() => {
    if (!slug) {
      setCompany(null);
      return;
    }
    const c = new AbortController();
    void findListingBySlug(slug)
      .then((l) => {
        if (!c.signal.aborted) setCompany(l);
      })
      .catch(() => {
        if (!c.signal.aborted) setCompany(null);
      });
    return () => c.abort();
  }, [slug]);
  return (
    <>
      <Hero eyebrow="Free request" title="Tell us about your project">
        <p>
          Complete three short steps. We may share your details with a relevant listed provider.
        </p>
      </Hero>
      <section className="section-space">
        <div className="site-container grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="rounded-sm border bg-card p-5 card-shadow rise-in sm:p-8">
            <QuoteForm
              {...(company?.name ? { initialCompany: company.name } : {})}
              {...(slug ? { initialCompanySlug: slug } : {})}
              {...(initialSize ? { initialSize } : {})}
              {...(initialZip ? { initialZip } : {})}
              {...(mappedProject ? { initialProject: mappedProject } : {})}
            />
          </div>
          <aside className="rounded-sm border bg-secondary p-6 lg:sticky lg:top-24">
            <h2 className="font-display text-2xl font-semibold">What happens next</h2>
            <ol className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
              <li>1. You submit project details — no payment information.</li>
              <li>2. We review the request and may share it with a listed local provider.</li>
              <li>3. That provider contacts you about availability, size, and their own terms.</li>
            </ol>
            <p className="mt-5 text-sm leading-6 text-muted-foreground">
              Yard Relay is a request and referral service, not a rental company. An account is
              optional.
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}
