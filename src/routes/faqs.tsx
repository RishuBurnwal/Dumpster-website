import { createFileRoute, Link } from "@tanstack/react-router";
import { FaqList, QuoteBand } from "@/components/site/primitives";
import { FaqJsonLd } from "@/components/site/home-sections";
import { PhotoHero } from "@/components/site/static-sections";

export const Route = createFileRoute("/faqs")({
  head: () => ({
    meta: [
      { title: "Dumpster Quote Request FAQs — Yard Relay" },
      {
        name: "description",
        content:
          "Answers about free quote requests, listed providers, dumpster sizes, and what happens next.",
      },
      { property: "og:title", content: "Dumpster Quote Request FAQs — Yard Relay" },
      {
        property: "og:description",
        content: "Clear answers about using the Yard Relay request directory.",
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
      <FaqJsonLd />
      <PhotoHero
        crumbs={[{ href: "/", label: "Home" }, { label: "FAQ" }]}
        eyebrow="Frequently asked questions"
        title="Dumpster rental questions, answered."
        lead={
          <p>
            Learn what the service does, how a request is handled, and what stays between you and
            the provider.
          </p>
        }
        image="/assets/images/dumpster-hauler.jpg?v=3"
        alt="Roll-off truck setting a container down"
      />
      <section className="section-space">
        <div className="site-container max-w-3xl">
          <FaqList />
          <p className="mt-8 font-bold">
            <Link to="/dumpster-rental-prices" className="text-primary underline-offset-4 hover:underline">
              See how dumpster rental pricing works →
            </Link>
          </p>
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
