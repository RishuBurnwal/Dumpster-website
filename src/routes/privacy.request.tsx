import { createFileRoute, Link } from "@tanstack/react-router";
import { SimpleForm } from "@/components/site/forms";
import { Bullets, LegalDocument, Paras, type LegalSection } from "@/components/site/static-sections";

export const Route = createFileRoute("/privacy/request")({
  head: () => ({
    meta: [
      { title: "Privacy Data Request — Yard Relay" },
      {
        name: "description",
        content: "Request access, correction, or deletion of personal information.",
      },
      { property: "og:title", content: "Privacy Data Request — Yard Relay" },
      { property: "og:description", content: "Submit a personal information request." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const sections: LegalSection[] = [
  {
    id: "what-you-can-ask",
    title: "What you can ask for",
    body: (
      <>
        <p>Using the form above, you can ask us to:</p>
        <Bullets
          items={[
            "Show you the personal information we hold that is tied to your email address.",
            "Correct details that are wrong or out of date.",
            "Delete the information you gave us, where the law lets us.",
          ]}
        />
      </>
    ),
  },
  {
    id: "how-we-handle-it",
    title: "How we handle a request",
    body: (
      <Paras
        items={[
          "We read each request, confirm that it comes from the email address involved, and reply to that address. We may ask a short follow-up question to be sure we find the right records.",
          "Some details must be kept for legal or security reasons. If we cannot remove something, we will tell you why.",
        ]}
      />
    ),
  },
  {
    id: "providers",
    title: "Information held by providers",
    body: (
      <p>
        If your request was shared with a listed provider, that company keeps its own copy. We can
        pass on a request to stop contact, but you may also need to write to the provider directly.
        Read more in our <Link to="/privacy">privacy policy</Link>.
      </p>
    ),
  },
];

function Page() {
  return (
    <LegalDocument
      crumbs={[{ href: "/", label: "Home" }, { href: "/privacy", label: "Privacy" }, { label: "Data request" }]}
      title="Submit a data request"
      lead="Ask to access, correct, or delete personal information tied to your email address."
      sections={sections}
    >
      <div className="rounded-lg border bg-card p-6 card-shadow">
        <h2 className="mb-4 text-2xl font-extrabold text-foreground">Your request</h2>
        <SimpleForm kind="privacy" />
      </div>
    </LegalDocument>
  );
}
