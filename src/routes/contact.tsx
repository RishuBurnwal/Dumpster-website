import { createFileRoute } from "@tanstack/react-router";
import { SimpleForm } from "@/components/site/forms";
import { PhotoHero, ReadyList, RequestPlan } from "@/components/site/static-sections";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Yard Relay" },
      {
        name: "description",
        content: "Contact the Yard Relay team with a question about the request service.",
      },
      { property: "og:title", content: "Contact Yard Relay" },
      { property: "og:description", content: "Send the Yard Relay team a message." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <PhotoHero
        crumbs={[{ href: "/", label: "Home" }, { label: "Contact" }]}
        eyebrow="Contact"
        title="Let's talk through the job."
        lead={
          <p>
            Write to us with the project address area, the type of debris, a rough amount, and the
            spot where a container could sit. Ask which sizes are usually offered, what a load may
            include, and how timing works. If you are unsure about a material, say so before it goes
            in. For a dumpster quote itself, the request form is faster.
          </p>
        }
        image="/assets/images/dumpster-delivery.jpg?v=3"
        alt="White roll-off truck delivering a dumpster"
      />

      <section className="section-space">
        <div className="site-container grid gap-12 lg:grid-cols-[.8fr_1.2fr]">
          <div className="rise-in space-y-8">
            <div>
              <h2 className="text-2xl font-extrabold">Before you write</h2>
              <p className="mt-4 leading-7 text-muted-foreground">
                The ZIP code decides which providers are listed for you. The load and the available
                space decide the size, and whether a material can go in at all.
              </p>
              <p className="mt-4 leading-7 text-muted-foreground">
                Do not send payment details, identity documents, or a full street address through
                this form.
              </p>
            </div>
            <div>
              <h3 className="text-lg font-extrabold">Concrete, dirt, or other heavy loads?</h3>
              <p className="mt-3 leading-7 text-muted-foreground">
                Dense material needs specific handling, and dirt is often refused. Describe the exact
                load in your message and ask the provider before choosing a container.
              </p>
            </div>
            <ReadyList
              items={[
                "Address or ZIP",
                "Project type",
                "Material list",
                "Approximate volume",
                "Proposed placement",
                "Timing",
              ]}
            />
          </div>
          <div className="rise-in rounded-lg border bg-card p-6 card-shadow" style={{ animationDelay: "120ms" }}>
            <h2 className="mb-4 text-2xl font-extrabold">Send a message</h2>
            <SimpleForm kind="contact" />
          </div>
        </div>
      </section>

      <RequestPlan
        title="A clear message gets answers sooner."
        copy="Share the job location and a rough description of the debris. Use your message to ask about container size, placement, terms, and what to expect next."
      />
    </>
  );
}
