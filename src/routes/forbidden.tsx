import { createFileRoute } from "@tanstack/react-router";
import { StatusPage } from "@/components/site/status-page";
export const Route = createFileRoute("/forbidden")({
  head: () => ({
    meta: [
      { title: "Access Forbidden — Yard Relay" },
      { name: "description", content: "You do not have access to this page." },
      { property: "og:title", content: "Access Forbidden — Yard Relay" },
      { property: "og:description", content: "This page is not available." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <StatusPage
      code="403 error"
      title="This page is not available."
      copy="You do not have permission to view this content. Return home to continue browsing public pages."
    />
  ),
});
