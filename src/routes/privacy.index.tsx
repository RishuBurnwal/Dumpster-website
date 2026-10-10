import { createFileRoute, Link } from "@tanstack/react-router";
import { Bullets, LegalDocument, Paras, type LegalSection } from "@/components/site/static-sections";

export const Route = createFileRoute("/privacy/")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Yard Relay" },
      {
        name: "description",
        content: "How Yard Relay handles information submitted through quote and contact requests.",
      },
      { property: "og:title", content: "Privacy Policy — Yard Relay" },
      { property: "og:description", content: "Read the Yard Relay privacy policy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const sections: LegalSection[] = [
  {
    id: "collection",
    title: "Information we collect",
    body: (
      <>
        <h3 className="text-lg font-extrabold text-foreground">What personal information do we collect?</h3>
        <Paras
          items={[
            "When you send a quote request or a message, we ask for your name, an email address or phone number, a ZIP code, and details about the project such as the debris, preferred size, timing, and any notes you add.",
            "This site does not take payments and does not ask for card numbers, bank details, or a street address.",
          ]}
        />
        <h3 className="text-lg font-extrabold text-foreground">When do we collect it?</h3>
        <Paras
          items={[
            "We collect information when you submit a quote request, write through the contact form, file a privacy request, create an account, or search a ZIP code or city. A ZIP you search may appear in the page address and stay in your browser history and in server logs.",
          ]}
        />
      </>
    ),
  },
  {
    id: "use",
    title: "How we use your information",
    body: (
      <>
        <p>We may use the information you give us to:</p>
        <Bullets
          items={[
            "Review your request and pass it to listed providers that look like a fit for your area.",
            "Send you a confirmation that the request arrived, and reply to your questions.",
            "Show content that matches the location you searched.",
            "Spot problems, prevent abuse, and improve how the site works.",
            "Follow up by email or phone about a request you submitted.",
          ]}
        />
      </>
    ),
  },
  {
    id: "providers",
    title: "Sharing with providers",
    body: (
      <Paras
        items={[
          "A quote request exists so a listed company can respond to you. The details you enter, including your contact information, may be shared with the provider or providers who can handle the job.",
          "A provider that receives your details manages them under its own practices. Yard Relay is not the rental company and does not control how a provider handles a customer relationship.",
        ]}
      />
    ),
  },
  {
    id: "protection",
    title: "How we protect your information",
    body: (
      <Paras
        items={[
          "We keep requests in an access-limited database, send site traffic over an encrypted connection, and restrict who on our team can view submitted details.",
          "No system is perfectly secure. Do not put payment information, identity numbers, or other sensitive data in a notes field.",
        ]}
      />
    ),
  },
  {
    id: "cookies",
    title: "Cookies and browser storage",
    body: (
      <>
        <p>
          We use cookies and similar browser storage that a site hands to your browser so it can
          remember a few things. We use them to:
        </p>
        <Bullets
          items={[
            "Remember a ZIP code you searched, on this device, for up to 30 days. You can clear it from the search box at any time.",
            "Keep you signed in if you create a customer account.",
          ]}
        />
        <p>
          Location pages show a map from Google Maps. Loading that map sends the place name in the
          embed address to Google, which applies its own privacy terms.
        </p>
      </>
    ),
  },
  {
    id: "disclosure",
    title: "Third-party disclosure",
    body: (
      <Paras
        items={[
          "We do not sell your personal information. We share it with the listed providers described above, and with partners that help us run the site, such as hosting and email delivery, who may only use it for that work.",
          "We may disclose information when the law requires it or to protect the rights and safety of our users and the site.",
        ]}
      />
    ),
  },
  {
    id: "calopa",
    title: "California Online Privacy Protection Act (CalOPPA)",
    body: (
      <Paras
        items={[
          "You may browse this site without giving us your name. A link to this policy appears in the footer of every page, and any changes will be posted here.",
          "To ask about or change information you gave us, use the privacy request form.",
        ]}
      />
    ),
  },
  {
    id: "coppa",
    title: "Children's Online Privacy Protection Act (COPPA)",
    body: (
      <Paras
        items={[
          "This site is for adults arranging a dumpster. We do not aim our service at children under 13 and do not knowingly collect their information.",
        ]}
      />
    ),
  },
  {
    id: "practices",
    title: "Fair information practices",
    body: (
      <Paras
        items={[
          "If a data breach affects your information, we will notify the people involved by email within a reasonable time, as the law requires, where we have their email address.",
        ]}
      />
    ),
  },
  {
    id: "can-spam",
    title: "CAN-SPAM Act",
    body: (
      <Paras
        items={[
          "We use your email address to confirm requests, reply to your messages, and send updates about a request you made. If we ever send promotional email, every message will say who it is from and include a simple way to stop receiving it.",
        ]}
      />
    ),
  },
  {
    id: "your-choices",
    title: "Your choices",
    body: (
      <p>
        You can ask to see, correct, or delete the personal information tied to your email address
        by using our <Link to="/privacy/request">privacy request form</Link>. We will review the
        request and reply to the email you provide.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        Questions about this policy? Send them through the <Link to="/contact">contact form</Link>{" "}
        and a member of the Yard Relay team will respond.
      </p>
    ),
  },
];

function Page() {
  return (
    <LegalDocument
      crumbs={[{ href: "/", label: "Home" }, { label: "Privacy" }]}
      title="Privacy Policy"
      lead="How Yard Relay handles information from this website, quote requests, and messages."
      updated="October 2026"
      sections={sections}
    >
      <p>
        This policy explains how we treat &ldquo;personally identifiable information&rdquo;, which
        is any detail that can be used alone or with other data to identify, contact, or locate a
        person. Please read it to see how Yard Relay collects, uses, protects, and otherwise handles
        your information.
      </p>
    </LegalDocument>
  );
}
