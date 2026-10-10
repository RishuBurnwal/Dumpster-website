import { createFileRoute } from "@tanstack/react-router";
import { StatusPage } from "@/components/site/status-page";
export const Route = createFileRoute("/server-error")({
  head: () => ({
    meta: [
      { title: "Server Error — Yard Relay" },
      { name: "description", content: "The requested page could not be loaded." },
      { property: "og:title", content: "Server Error — Yard Relay" },
      { property: "og:description", content: "The requested page could not be loaded." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <StatusPage
      code="500 error"
      title="Something went wrong on our side."
      copy="The page could not be loaded. Please return home and try again later."
    />
  ),
});
