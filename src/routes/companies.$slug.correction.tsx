import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { SimpleForm } from "@/components/site/forms";
import { PageIntro } from "@/components/site/primitives";
import { findListingBySlug } from "@/lib/directory";
export const Route = createFileRoute("/companies/$slug/correction")({
  loader: async ({ params }) => {
    const c = await findListingBySlug(params.slug);
    if (!c) throw notFound();
    return c;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `Report Listing Information — ${loaderData?.name ?? "Yard Relay"}` },
      { name: "description", content: "Report incorrect information on a company listing." },
      { property: "og:title", content: "Report Incorrect Listing Information" },
      { property: "og:description", content: "Help keep directory information accurate." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const c = Route.useLoaderData();
  return (
    <>
      <PageIntro eyebrow="Listing correction" title={`Report information for ${c.name}`}>
        <p>Tell us what appears incorrect. This form does not reach the provider directly.</p>
      </PageIntro>
      <section className="section-space">
        <div className="site-container max-w-2xl">
          <Link
            className="mb-7 inline-block font-bold text-primary underline"
            to="/companies/$slug"
            params={{ slug: c.slug }}
          >
            Back to company profile
          </Link>
          <div className="rounded-lg border bg-card p-6 card-shadow">
            <SimpleForm kind="correction" />
          </div>
        </div>
      </section>
    </>
  );
}
