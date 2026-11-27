// @ts-nocheck — routeTree.gen.ts is rebuilt on `vite build`.
import { createFileRoute, Link } from "@tanstack/react-router";
import { FaqList, QuoteBand, SectionHeading, SizePreviewCard } from "@/components/site/primitives";
import { ZipSizeSplit } from "@/components/site/page-guide";
import { PhotoHero, ReadyList } from "@/components/site/static-sections";
import { SizeCompareDisclosure } from "@/components/site/home-sections";
import { faqs, SIZE_PAGES } from "@/lib/site-data";

export const Route = createFileRoute("/dumpster-sizes/")({
  head: () => ({
    meta: [
      { title: "Dumpster Sizes — Yard Relay" },
      {
        name: "description",
        content: "Compare 10, 15, 20, 30, and 40-yard dumpster sizes before you request a quote.",
      },
      { property: "og:title", content: "Dumpster Sizes — Yard Relay" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const SIZE_FAQS = faqs.filter((item) =>
  ["What dumpster size", "Does it cost anything", "How long is a standard", "What if I have concrete"].some((key) =>
    item.q.startsWith(key),
  ),
);

function Page() {
  return (
    <>
      <PhotoHero
        crumbs={[{ href: "/", label: "Home" }, { label: "Sizes" }]}
        eyebrow="Sizes"
        title="Compare sizes. Choose with confidence."
        lead={
          <p>
            Cubic yards describe volume. Material weight and access decide the container a provider
            can actually deliver. Compare the sizes we list, then send a request.
          </p>
        }
        image="/assets/images/dumpster-construction.jpg?v=3"
        alt="Large roll-off container on a truck"
      />
      <ZipSizeSplit
        searchId="sizes-area-check"
        title="Check your ZIP, then pick a size"
        copy="Search a ZIP or city so the listing URL keeps that location. Open a size page when you know the volume you need."
      />
      <section className="section-space">
        <div className="site-container">
          <SectionHeading
            title="Which size fits the job?"
            copy="Each page covers typical uses. Confirm dimensions with the listed provider."
          />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {SIZE_PAGES.map((size) => (
              <SizePreviewCard key={size.slug} size={size} showImage />
            ))}
          </div>
          <SizeCompareDisclosure />
          <p className="mt-6 max-w-3xl text-sm leading-6 text-muted-foreground">
            Examples are not a specification for a delivered container. Confirm the exterior size,
            the placement surface, gates, overhead obstacles, truck access, included weight, and the
            current terms for your address. Pickup-load counts are a rough volume comparison only.
          </p>
        </div>
      </section>
      <section className="section-space bg-secondary">
        <div className="site-container max-w-3xl">
          <SectionHeading title="Common questions" />
          <FaqList items={SIZE_FAQS} />
          <Link to="/faqs" className="mt-4 inline-block text-sm font-bold text-primary">
            See all questions →
          </Link>
        </div>
      </section>
      <section className="section-space">
        <div className="site-container max-w-3xl">
          <ReadyList
            title="Unsure between two sizes? Have these ready"
            items={["Your ZIP code", "What is going in", "Where the container could sit"]}
          />
        </div>
      </section>
      <QuoteBand />
    </>
  );
}
