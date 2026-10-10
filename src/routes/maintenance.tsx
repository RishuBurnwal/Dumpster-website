import { createFileRoute } from "@tanstack/react-router";
import { StatusPage } from "@/components/site/status-page";
export const Route = createFileRoute("/maintenance")({
  head: () => ({
    meta: [
      { title: "Maintenance — Yard Relay" },
      { name: "description", content: "Yard Relay is temporarily unavailable for maintenance." },
      { property: "og:title", content: "Maintenance — Yard Relay" },
      { property: "og:description", content: "The site is temporarily unavailable." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <StatusPage
      code="Scheduled maintenance"
      title="We’ll be back soon."
      copy="The request service is temporarily unavailable while updates are completed. Please check back later."
    />
  ),
});
