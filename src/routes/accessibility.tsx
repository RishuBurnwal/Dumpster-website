import { createFileRoute, Link } from "@tanstack/react-router";
import { Bullets, LegalDocument, Paras, type LegalSection } from "@/components/site/static-sections";

export const Route = createFileRoute("/accessibility")({
  head: () => ({
    meta: [
      { title: "Accessibility Statement — Yard Relay" },
      {
        name: "description",
        content: "Yard Relay's commitment to an accessible dumpster request experience.",
      },
      { property: "og:title", content: "Accessibility Statement — Yard Relay" },
      { property: "og:description", content: "Read about accessibility support and feedback." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const sections: LegalSection[] = [
  {
    id: "approach",
    title: "Our approach",
    body: (
      <>
        <p>We build pages so they can be used with a keyboard, a screen reader, or a phone. That includes:</p>
        <Bullets
          items={[
            "Clear headings in a logical order on every page.",
            "Labeled form fields and error messages that do not rely on color alone.",
            "Visible focus outlines for links, buttons, and menus.",
            "Text alternatives for meaningful images.",
            "Layouts that resize from small phones to wide desktop screens.",
          ]}
        />
      </>
    ),
  },
  {
    id: "navigation",
    title: "Moving around the site",
    body: (
      <Paras
        items={[
          "The main menu opens with a keyboard, closes with Escape, and supports the arrow keys inside open panels. A skip link at the top of each page jumps straight to the main content.",
          "Animations are short and decorative. If your device asks for reduced motion, we switch the looping movement off.",
        ]}
      />
    ),
  },
  {
    id: "ongoing",
    title: "Ongoing work",
    body: (
      <Paras
        items={[
          "Accessibility is a continuing practice, not a finished task. We review pages as content and features change, and we fix barriers when we find them.",
          "Some third-party content, such as embedded maps, follows its own provider's accessibility practices and may not meet every standard we aim for.",
        ]}
      />
    ),
  },
  {
    id: "feedback",
    title: "Share feedback",
    body: (
      <p>
        If something on the site is hard to use, tell us which page and what went wrong through the{" "}
        <Link to="/contact">contact form</Link>. We read every report and will try to offer another
        way to get what you need.
      </p>
    ),
  },
];

function Page() {
  return (
    <LegalDocument
      crumbs={[{ href: "/", label: "Home" }, { label: "Accessibility" }]}
      title="Accessibility Statement"
      lead="We want the request and directory experience to work for as many people as possible."
      sections={sections}
    />
  );
}
