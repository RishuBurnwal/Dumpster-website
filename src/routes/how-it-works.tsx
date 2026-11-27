import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Hero, ImageSplit, QuoteBand } from "@/components/site/primitives";
import { steps } from "@/lib/site-data";
export const Route = createFileRoute("/how-it-works")({
  head: () => ({
    meta: [
      { title: "How Dumpster Quote Requests Work — Yard Relay" },
      {
        name: "description",
        content:
          "Learn how Yard Relay reviews requests and may connect people with listed dumpster providers.",
      },
      { property: "og:title", content: "How Dumpster Quote Requests Work — Yard Relay" },
      {
        property: "og:description",
        content: "Four simple steps from project details to a possible provider quote.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return (
    <>
      <Hero eyebrow="How it works" title="A clear path from project details to a possible quote">
        <p>
          Yard Relay makes requesting easier while keeping provider availability and your final
          decision transparent.
        </p>
      </Hero>
      <section className="section-space">
        <div className="site-container max-w-4xl">
          <div className="space-y-4">
            {steps.map(([n, t, c]) => (
              <article
                className="grid gap-4 rounded-lg border bg-card p-6 sm:grid-cols-[5rem_1fr]"
                key={n}
              >
                <span className="text-3xl font-extrabold text-primary">{n}</span>
                <div>
                  <h2 className="text-xl font-extrabold">{t}</h2>
                  <p className="mt-2 leading-7 text-muted-foreground">{c}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-16 space-y-14 sm:space-y-16">
            <ImageSplit
              image="/assets/images/dumpster-delivery.jpg?v=3"
              alt="A roll-off dumpster being delivered to a property"
              eyebrow="On site"
              title="The container comes to you"
              copy="Once you choose a provider, delivery and pickup are arranged directly with them. You fill the container on your own schedule."
            />
            <ImageSplit
              flip
              image="/assets/images/dumpster-hauler.jpg?v=3"
              alt="A skip loader truck collecting a full container"
              eyebrow="Collection"
              title="Collection is arranged with your provider"
              copy="When the container is full, the provider collects it. Heavier loads such as concrete or soil can affect the size you should book, so confirm that with them first."
            />
          </div>
          <div className="mt-10 rounded-lg bg-secondary p-7">
            <h2 className="text-xl font-extrabold">Still have questions?</h2>
            <p className="mt-2 text-muted-foreground">
              Read straightforward answers about providers, quotes, and your data.
            </p>
            <Button asChild variant="outline" className="mt-5">
              <Link to="/faqs">Read the FAQs</Link>
            </Button>
          </div>
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
