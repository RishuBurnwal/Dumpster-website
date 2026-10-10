import { createFileRoute, Link } from "@tanstack/react-router";
import { Bullets, LegalDocument, Paras, type LegalSection } from "@/components/site/static-sections";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use — Yard Relay" },
      {
        name: "description",
        content: "The terms for using Yard Relay's request and referral service.",
      },
      { property: "og:title", content: "Terms of Use — Yard Relay" },
      { property: "og:description", content: "Read the Yard Relay terms of use." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const sections: LegalSection[] = [
  {
    id: "acceptance",
    title: "Acceptance of these terms",
    body: (
      <Paras
        items={[
          "By using this website or sending a request through it, you agree to these terms. If you do not agree, please do not use the site.",
          "These terms cover the Yard Relay website and its request service only. They do not form a rental contract, and they are separate from any agreement you make with a provider.",
        ]}
      />
    ),
  },
  {
    id: "service",
    title: "What Yard Relay is",
    body: (
      <Paras
        items={[
          "Yard Relay is a request and referral service. You describe a project, and we may share that request with listed local providers who could handle it.",
          "We do not own dumpsters, deliver containers, or rent equipment. We are not a party to a rental between you and a provider.",
        ]}
      />
    ),
  },
  {
    id: "requests",
    title: "Sending a request",
    body: (
      <>
        <Paras
          items={[
            "Submitting a request is free. You agree that the information you give is accurate and that you are allowed to share it.",
            "A request is an inquiry, not an order. Sending one does not reserve a container, and nothing is scheduled until a provider confirms it with you.",
          ]}
        />
      </>
    ),
  },
  {
    id: "delivery",
    title: "Delivery and pickup",
    body: (
      <Paras
        items={[
          "Delivery and pickup are arranged by the provider, not by Yard Relay. Dates and windows can change because of weather, road conditions, traffic, landfill delays, or equipment problems.",
          "We cannot guarantee any delivery time. Confirm the schedule directly with the provider.",
        ]}
      />
    ),
  },
  {
    id: "pricing",
    title: "Prices and payment",
    body: (
      <Paras
        items={[
          "Yard Relay does not publish a price list and does not collect payment. Any price you see is quoted by a provider, who sets its own rates and payment terms.",
          "Ask the provider to confirm the total, what it includes, and any extra charges before you agree to anything.",
        ]}
      />
    ),
  },
  {
    id: "fees",
    title: "Fees and surcharges",
    body: (
      <Paras
        items={[
          "Providers may charge environmental, fuel, permit, or other fees. Those fees belong to the provider's terms. Yard Relay adds no fee to a request and does not set or collect provider charges.",
        ]}
      />
    ),
  },
  {
    id: "cancellation",
    title: "Changes and cancellations",
    body: (
      <Paras
        items={[
          "Because a request is only an inquiry, you can stop at any time before you accept a provider's terms. Once you book with a provider, its cancellation rules apply, and any fees are decided by that provider.",
        ]}
      />
    ),
  },
  {
    id: "weight",
    title: "Weight and loading",
    body: (
      <Paras
        items={[
          "Containers have weight limits that depend on size and type. You are responsible for following the loading rules the provider gives you, including any limit on weight or fill height.",
          "Overweight or improper loading can lead to charges from the provider. Ask about included weight before you book.",
        ]}
      />
    ),
  },
  {
    id: "duration",
    title: "Rental period",
    body: (
      <Paras
        items={[
          "How long a container stays is set in the agreement between you and the provider, including what an extra day costs. Confirm the length before you accept.",
        ]}
      />
    ),
  },
  {
    id: "permits",
    title: "Permits and placement",
    body: (
      <Paras
        items={[
          "Some places require a permit or approval to put a container on a street or other public space. You are responsible for finding out whether one is needed and for getting it.",
          "Yard Relay does not research local rules and cannot say whether a permit applies at your address.",
        ]}
      />
    ),
  },
  {
    id: "prohibited",
    title: "Prohibited materials",
    body: (
      <>
        <p>
          Laws and landfill rules forbid certain items in containers. Typical examples include
          tires, batteries, paint and solvents, oils, asbestos, medical waste, and contaminated
          soil. See our <Link to="/prohibited-materials">prohibited materials</Link> overview and
          the provider's own list.
        </p>
        <p>
          You are responsible for what you put in a container. Providers may refuse or charge for
          prohibited items.
        </p>
      </>
    ),
  },
  {
    id: "responsibility",
    title: "Your responsibilities",
    body: (
      <>
        <p>When you use the service you agree to:</p>
        <Bullets
          items={[
            "Give accurate contact and project information.",
            "Use the site only for real requests, not to test, scrape, or overload it.",
            "Follow the laws and provider rules that apply to your project.",
          ]}
        />
      </>
    ),
  },
  {
    id: "liability",
    title: "Disclaimer and limit of liability",
    body: (
      <Paras
        items={[
          "The site and its content are provided as they are. Directory details and guides are for planning and may be out of date or incomplete. We do not promise that you will receive a quote or a response, or that a provider will meet your needs.",
          "To the fullest extent the law allows, Yard Relay is not liable for losses that arise from a provider's work, a rental agreement, property damage, or your use of the information on this site.",
        ]}
      />
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: (
      <Paras
        items={[
          "These terms are governed by the laws of the United States and the state in which Yard Relay operates, without regard to conflict-of-law rules. If part of these terms is found unenforceable, the rest remains in effect.",
        ]}
      />
    ),
  },
  {
    id: "changes",
    title: "Changes to the terms",
    body: (
      <Paras
        items={[
          "We may update these terms from time to time. The latest version is posted on this page, and using the site after a change means you accept the new version.",
        ]}
      />
    ),
  },
  {
    id: "contact",
    title: "Contact and entire agreement",
    body: (
      <p>
        These terms are the whole agreement between you and Yard Relay about use of the site. For
        questions, write to us through the <Link to="/contact">contact form</Link>.
      </p>
    ),
  },
];

function Page() {
  return (
    <LegalDocument
      crumbs={[{ href: "/", label: "Home" }, { label: "Terms" }]}
      title="Terms of Use"
      lead="The terms for using this website and its request and referral service."
      updated="October 2026"
      numbered
      sections={sections}
    >
      <p>
        Yard Relay connects people who need a dumpster with listed local providers. These terms
        explain how the site works, what we do and do not do, and what you are responsible for.
      </p>
    </LegalDocument>
  );
}
