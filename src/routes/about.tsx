import { createFileRoute } from "@tanstack/react-router";
import { QuoteBand, Checklist } from "@/components/site/primitives";
import { PhotoHero, RequestPlan } from "@/components/site/static-sections";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Yard Relay — A Dumpster Request Service" },
      {
        name: "description",
        content: "Learn about Yard Relay's mission and role as a request and referral service.",
      },
      { property: "og:title", content: "About Yard Relay" },
      {
        property: "og:description",
        content: "A clear, honest way to request local dumpster quotes.",
      },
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
        crumbs={[{ href: "/", label: "Home" }, { label: "About" }]}
        eyebrow="About Yard Relay"
        title="A calmer way to start a dumpster request."
        lead={
          <p>
            Yard Relay is built around the questions that come up before a container is booked: what
            is going in, how much of it there is, where the box can sit, and who serves the address.
            We give you a practical starting point, then pass your details to listed local
            providers who confirm the specifics. Our guides help you prepare. They do not replace a
            provider's quote or your city's rules.
          </p>
        }
        image="/assets/images/dumpster-residential.jpg?v=3"
        alt="Roll-off dumpster parked beside a house during a cleanout"
      />

      <section className="section-space">
        <div className="site-container grid gap-12 lg:grid-cols-2">
          <div className="rise-in">
            <h2 className="text-3xl font-extrabold">Know the job. Send the request.</h2>
            <p className="mt-5 leading-8 text-muted-foreground">
              You do not need a perfect volume estimate. A ZIP code, a short description of the
              debris, and a rough idea of where the container could go are enough for a provider to
              start a useful conversation.
            </p>
            <h3 className="mt-8 text-xl font-extrabold">What we do</h3>
            <p className="mt-3 leading-8 text-muted-foreground">
              Yard Relay is a request and matching service. We collect your project details, keep a
              directory of provider listings, and may share a request with local companies that
              look like a fit.
            </p>
            <p className="mt-4 leading-8 text-muted-foreground">
              We are not the rental company. Each provider sets its own pricing, availability,
              delivery terms, and rental agreement.
            </p>
          </div>
          <div className="rise-in rounded-lg border bg-card p-7 card-shadow" style={{ animationDelay: "120ms" }}>
            <h2 className="text-xl font-extrabold">Our commitments</h2>
            <div className="mt-6">
              <Checklist
                items={[
                  "No payment details in the quote request",
                  "No customer account required",
                  "No made-up reviews or ratings",
                  "No promise of a quote or provider response",
                  "A clear line between Yard Relay and the providers",
                ]}
              />
            </div>
          </div>
        </div>
      </section>

      <RequestPlan />
      <QuoteBand />
    </>
  );
}
