import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/quote/thank-you")({
  validateSearch: (s: Record<string, unknown>) => ({
    ref: typeof s["ref"] === "string" ? s["ref"] : "HM-DEMO01",
  }),
  head: () => ({
    meta: [
      { title: "Request Received — Yard Relay" },
      { name: "description", content: "Your dumpster quote request confirmation and next steps." },
      { property: "og:title", content: "Request Received — Yard Relay" },
      {
        property: "og:description",
        content: "Your dumpster quote request has been received for review.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ThankYou,
});
function ThankYou() {
  const { ref } = Route.useSearch();
  return (
    <section className="site-container py-20">
      <div className="mx-auto max-w-2xl rounded-lg border bg-card p-8 text-center card-shadow">
        <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
        <p className="mt-6 text-sm font-extrabold uppercase text-primary">Request received</p>
        <h1 className="mt-3 text-4xl font-extrabold">Thank you for sharing your project.</h1>
        <p className="mt-5 text-lg leading-8 text-muted-foreground">
          Our team will review your request. If a relevant provider is available, they may contact
          you directly. A quote or response time is not guaranteed.
        </p>
        <div className="mx-auto mt-7 max-w-sm rounded-md bg-secondary p-4">
          <span className="text-sm text-muted-foreground">Reference number</span>
          <strong className="mt-1 block text-xl">{ref}</strong>
        </div>
        <h2 className="mt-9 text-xl font-extrabold">What happens next</h2>
        <ol className="mt-4 space-y-2 text-left leading-7 text-muted-foreground">
          <li>1. Staff review the project details.</li>
          <li>2. We look for a relevant listed provider.</li>
          <li>3. A provider may contact you to discuss a quote.</li>
        </ol>
        <Button asChild className="mt-9">
          <Link to="/">Return home</Link>
        </Button>
      </div>
    </section>
  );
}
