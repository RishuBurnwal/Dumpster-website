import { createFileRoute, Link } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { Bullets, LegalDocument, type LegalSection } from "@/components/site/static-sections";
import { getGuidePage } from "@/lib/site-data";

const page = getGuidePage("prohibited-materials")!;

export const Route = createFileRoute("/prohibited-materials")({
  head: () => ({
    meta: [
      { title: `${page.title} — Yard Relay` },
      { name: "description", content: page.blurb },
      { property: "og:title", content: page.title },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const sections: LegalSection[] = [
  {
    id: "hazardous",
    title: "Hazardous materials",
    body: (
      <Bullets
        items={[
          "Asbestos",
          "Batteries",
          "Chemical products",
          "Oils mixed with solvents, gasoline, or similar",
          "Hazardous waste",
          "Herbicides and pesticides",
          "Industrial waste",
          "Medical waste",
          "Lead paint chips and petroleum-contaminated soil",
          "Radioactive materials",
          "Solvents",
        ]}
      />
    ),
  },
  {
    id: "flammable",
    title: "Flammable materials",
    body: (
      <Bullets
        items={[
          "Aerosol cans",
          "Liquids of any kind",
          "Gasoline",
          "Oil-based products",
          "Other flammable liquids",
          "Propane tanks",
          "Transmission fluid",
        ]}
      />
    ),
  },
  {
    id: "other",
    title: "Other restricted items",
    body: (
      <>
        <Bullets
          items={[
            "Animals",
            "Antifreeze",
            "Barrels",
            "Computers and monitors",
            "Dirt",
            "Fluorescent tubes",
            "Microwaves",
            "Paint, apart from fully dried latex cans with no liquid left",
            "Railroad ties",
            "Televisions",
            "Tires",
          ]}
        />
        <p>
          Refrigerators and other appliances may need special handling, so name them in your
          request.
        </p>
      </>
    ),
  },
  {
    id: "unsure",
    title: "If you are unsure",
    body: (
      <p>
        Ask before you load. Describe the item in your <Link to="/quote" search={{ company: "" }}>quote request</Link>{" "}
        or to the provider who quotes you, and follow their list. Many of these items also depend on
        your city, so confirm local rules for anything unusual.
      </p>
    ),
  },
];

function Page() {
  return (
    <LegalDocument
      crumbs={[{ href: "/", label: "Home" }, { label: "Prohibited materials" }]}
      title="Prohibited materials"
      lead="Items that usually cannot go in a dumpster, and what to do when you are not sure."
      sections={sections}
    >
      <p>
        For safety and environmental reasons, the items below are commonly refused by haulers and
        landfills. This is a planning overview, not a legal list: the provider who delivers your
        container sets the final rules.
      </p>
      <div className="flex gap-3 rounded-sm border border-primary/40 bg-brand-soft p-4 text-foreground">
        <TriangleAlert className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="leading-7">
          <strong>Warning:</strong> Putting a prohibited item in a container can lead to extra
          charges from the provider and possible legal consequences.
        </p>
      </div>
    </LegalDocument>
  );
}
