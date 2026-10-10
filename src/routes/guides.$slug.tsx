import { createFileRoute, notFound } from "@tanstack/react-router";
import { GuideArticle } from "@/components/site/guide-page";
import { getGuidePage } from "@/lib/site-data";

const NESTED = new Set(["materials", "weight", "permits", "capacity"]);

export const Route = createFileRoute("/guides/$slug")({
  loader: ({ params }) => {
    if (!NESTED.has(params.slug)) throw notFound();
    const page = getGuidePage(params.slug);
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.title ?? "Guide"} — Yard Relay` },
      { name: "description", content: loaderData?.blurb ?? "Yard Relay planning guide." },
      { property: "og:title", content: loaderData?.title ?? "Guide" },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return <GuideArticle page={Route.useLoaderData()} />;
}
