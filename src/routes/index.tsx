import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FaqList,
  ImageSplit,
  QuoteBand,
  SectionHeading,
  SizePreviewCard,
} from "@/components/site/primitives";
import { DirectorySearchBar } from "@/components/site/directory-search-bar";
import { ZipSizeSplit } from "@/components/site/page-guide";
import {
  FaqJsonLd,
  FeaturedProjectRow,
  FeaturedStatesBand,
  GuidesPreview,
  MaterialsBand,
  QuickStepCards,
  RequestBriefCard,
  ReviewsBand,
  SizeCompareDisclosure,
} from "@/components/site/home-sections";
import { SIZE_PAGES, steps } from "@/lib/site-data";
import { useDirectorySearch } from "@/lib/directory";
import type { InitialSearch } from "@/lib/directory";
import { loadInitialSearch } from "@/lib/directory.server";
import { SearchResults } from "@/components/site/search-results";
import { useState } from "react";

export const Route = createFileRoute("/")({
  // An incoming ?q= arrives from the server-side /search redirect. It is read once to seed the box
  // and then removed from the bar, so the URL stays clean as the owner asked.
  // Every key is optional, so the many existing `<Link to="/">` calls keep compiling: a required
  // search shape would force a `search` prop on each of them.
  validateSearch: (
    search: Record<string, unknown>,
  ): { q?: string; zip?: string; size?: string } => {
    const out: { q?: string; zip?: string; size?: string } = {};
    const q = asText(search["q"]);
    const zip = asText(search["zip"]);
    const size = asText(search["size"]);
    if (q) out.q = q;
    if (zip) out.zip = zip;
    if (size) out.size = size;
    return out;
  },
  // Runs on the server for the first paint and in the browser for later navigations. Resolving the
  // term here is what puts real companies in the served HTML: the hook below fetches in an effect,
  // and effects do not run while server rendering, so an unresolved page would ship "0 companies".
  loader: ({ location }) => {
    const s = location.search as { q?: string; zip?: string; size?: string };
    return loadInitialSearch({ data: { term: s.q || s.zip || "", size: s.size || "" } });
  },
  head: () => ({
    meta: [
      { title: "Yard Relay — Request Local Dumpster Quotes" },
      {
        name: "description",
        content:
          "Tell us about your project and request free quotes from listed local dumpster providers.",
      },
      { property: "og:title", content: "Yard Relay — Request Local Dumpster Quotes" },
      {
        property: "og:description",
        content: "A simple, no-payment way to request local dumpster quotes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "preload",
        href: "/assets/images/hero-mobile.jpg?v=1",
        as: "image",
        type: "image/jpeg",
        media: "(max-width: 639px)",
      },
      {
        rel: "preload",
        href: "/assets/images/hero-banner.jpg?v=3",
        as: "image",
        type: "image/jpeg",
        media: "(min-width: 640px)",
      },
    ],
  }),
  component: HomePage,
});

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value : "";
}

function HomePage() {
  const incoming = Route.useSearch();
  const initial: InitialSearch | undefined = Route.useLoaderData() ?? undefined;
  const [committed, setCommitted] = useState(() => incoming.q || incoming.zip || "");
  const [size, setSize] = useState(() => incoming.size || "");
  const { results, loading, truncated, queryKind } = useDirectorySearch(committed, size, initial);
  const seedText = incoming.q || incoming.zip;

  return (
    <>
      <FaqJsonLd />
      <section className="hero-surface border-b">
        <div className="hero-copy site-container pb-12 pt-16 text-left sm:pb-16 sm:pt-20">
          <div>
            <p className="mb-4 inline-flex items-center gap-3 text-xs font-extrabold uppercase tracking-[0.18em] text-white/90 sm:text-sm">
              <span className="gold-dash" aria-hidden="true" />
              Local dumpster quote requests
            </p>
            <h1 className="max-w-4xl text-balance text-3xl font-extrabold leading-[1.1] text-white drop-shadow sm:text-5xl lg:text-6xl">
              Find the right dumpster for your project.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-white/90 sm:text-lg sm:leading-8">
              Yard Relay is a request and referral service — not a rental company. Search a ZIP,
              city, or state, then send a free quote request. No payment details.
            </p>
            <div className="search-slot relative z-40 mt-9 w-full max-w-3xl isolate">
              <DirectorySearchBar
                id="home-zip"
                initialText={seedText}
                onUnresolved={(term) => {
                  setCommitted(term);
                  document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              />
            </div>
            <div className="relative z-0 mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs font-bold text-white/90 sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4" aria-hidden="true" /> Free to request
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4" aria-hidden="true" /> No payment details
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4" aria-hidden="true" /> Account optional
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4" aria-hidden="true" /> Local listed providers
              </span>
            </div>
            <a href="#quick-steps" className="mt-8 inline-flex text-sm font-bold text-white/90 hover:text-white">
              First, find your size ↓
            </a>
          </div>
        </div>
      </section>
      <div id="quick-steps">
        <QuickStepCards />
      </div>
      <section className="trust-rail" aria-label="Why request here">
        <div className="trust-track">
          {[0, 1].flatMap((copy) =>
            ["Free to request", "No payment details", "Account optional", "Local listed providers"].map(
              (item) => (
                <span key={`${copy}-${item}`} className="inline-flex items-center gap-2 px-2">
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {item}
                </span>
              ),
            ),
          )}
        </div>
      </section>

      {/* Results sit directly under the search box so a search is answered on screen, with no
          scrolling. Nothing is listed until the user searches, matching the reference site. */}
      {committed ? (
      <section id="results" className="scroll-mt-24 border-b bg-secondary py-10">
        <div className="site-container">
          <SearchResults
            results={results}
            queryKind={queryKind}
            query={committed}
            loading={loading}
            truncated={truncated}
            size={size}
            onClearSize={() => setSize("")}
          />
        </div>
      </section>
      ) : null}

      <ZipSizeSplit
        searchId="home-area-check"
        eyebrow="Location check"
        title="Start with your ZIP code"
        copy="Enter a ZIP or city to open listed providers. Then pick a size and send a quote request — we do not publish rental prices on this site."
        onUnresolved={(term) => {
          setCommitted(term);
          document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />

      <section className="section-space">
        <div className="site-container">
          <SectionHeading
            eyebrow="Sizes"
            title="Find your fit"
            copy="Each size has its own page. Dimensions below are examples — confirm the container with the listed provider."
          />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SIZE_PAGES.filter((size) => size.band === "fit").map((size, index) => (
              <div key={size.slug} className="rise-in" style={{ animationDelay: `${index * 80}ms` }}>
                <SizePreviewCard size={size} />
              </div>
            ))}
          </div>
          <SizeCompareDisclosure />
        </div>
      </section>
      <section className="section-space bg-secondary">
        <div className="site-container">
          <SectionHeading
            eyebrow="Other loads"
            title="A different kind of load"
            copy="Smaller boxes and heavy-material options. Dimensions vary by provider — ask before you book the container."
          />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SIZE_PAGES.filter((size) => size.band === "other").map((size, index) => (
              <div key={size.slug} className="rise-in" style={{ animationDelay: `${index * 80}ms` }}>
                <SizePreviewCard size={size} />
              </div>
            ))}
          </div>
        </div>
      </section>
      <FeaturedProjectRow />
      <section className="section-space">
        <div className="site-container">
          <SectionHeading
            eyebrow="A straightforward process"
            title="How requests work"
            copy="You stay in control from the first search to any final rental decision."
          />
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(16rem,20rem)]">
            <div className="grid gap-4 sm:grid-cols-2">
              {steps.map(([number, title, copy]) => (
                <div
                  key={number}
                  className="edge-card rounded-sm border bg-card p-6 card-shadow"
                >
                  <span className="inline-flex h-10 min-w-10 items-center justify-center rounded-sm bg-primary px-2 text-sm font-extrabold text-primary-foreground">
                    {number}
                  </span>
                  <h3 className="mt-6 text-lg font-extrabold">{title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{copy}</p>
                </div>
              ))}
            </div>
            <RequestBriefCard />
          </div>
        </div>
      </section>
      <MaterialsBand />
      <section className="section-space">
        <div className="site-container space-y-16 sm:space-y-20">
          <ImageSplit
            image="/assets/images/dumpster-residential.jpg?v=3"
            alt="A roll-off dumpster being loaded outside a house"
            eyebrow="Home cleanouts"
            title="One container, cleared out at your pace"
            copy="Whether it is a garage cleanout, a move, or a backyard project, a roll-off container sits on site so you can fill it over days instead of rushing a single pickup."
          />
          <ImageSplit
            flip
            image="/assets/images/dumpster-construction.jpg?v=3"
            alt="A construction dumpster filled with timber offcuts beside a building"
            eyebrow="Renovation and build"
            title="Sized for debris-heavy jobs"
            copy="Roofing tear-offs, kitchen remodels and framing offcuts need a container that takes heavy, bulky waste. Compare sizes and request a quote from a listed provider."
          />
          <ImageSplit
            image="/assets/images/dumpster-delivery.jpg?v=3"
            alt="A roll-off dumpster being delivered"
            eyebrow="Delivery"
            title="Placed where the truck can reach"
            copy="Providers need a clear path, overhead room, and a surface that can take the weight. Mention driveway or street placement on your request."
          />
          <ImageSplit
            flip
            image="/assets/images/dumpster-hauler.jpg?v=3"
            alt="A truck hauling a dumpster"
            eyebrow="Pickup"
            title="Call when the load is ready"
            copy="Rental days and pickup windows are set with the listed company, not on this site. Share timing so they can plan the haul."
          />
        </div>
      </section>
      <ReviewsBand />
      <FeaturedStatesBand />
      <GuidesPreview />
      <section className="section-space">
        <div className="site-container grid gap-10 lg:grid-cols-[.7fr_1.3fr]">
          <SectionHeading
            eyebrow="Good to know"
            title="Frequently asked questions"
            copy="Clear answers about what Yard Relay is—and what it is not."
          />
          <div>
            <FaqList limit={4} />
            <Button asChild variant="link" className="mt-6 h-auto p-0">
              <Link to="/faqs">
                See all FAQs <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
