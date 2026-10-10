import { createFileRoute } from "@tanstack/react-router";
import { GuideArticle } from "@/components/site/guide-page";
import { getGuidePage } from "@/lib/site-data";

const page = getGuidePage("how-pricing-works")!;

export const Route = createFileRoute("/dumpster-rental-prices")({
  head: () => ({
    meta: [
      { title: `${page.title} — Yard Relay` },
      { name: "description", content: page.blurb },
      { property: "og:title", content: page.title },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <GuideArticle page={page} />,
});
