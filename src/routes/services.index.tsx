import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LoadScene } from "@/components/site/load-scene";
import { SUPPORT_PHONE_LABEL, SUPPORT_PHONE_TEL } from "@/lib/site-data";

export const Route = createFileRoute("/services/")({
  head: () => ({
    meta: [
      { title: "House Cleanout Dumpster Quotes — Yard Relay" },
      {
        name: "description",
        content:
          "Find a listed dumpster provider for a house cleanout. Start with your ZIP. No payment details and no account required.",
      },
      { property: "og:title", content: "House Cleanout Dumpster Quotes — Yard Relay" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const SIZES = [
  { key: "3", slug: "3-yard", mark: "3", unit: "YARD", quote: false, count: 1, title: "Small cleanup", copy: "A small cleanup when the pile is only a few bulky items. Confirm the container with the provider.", loads: "About 1 pickup load" },
  { key: "10", slug: "10-yard", mark: "10", unit: "YARD", quote: true, count: 4, title: "Garage & small room", copy: "A starting point for a focused cleanup with boxes and smaller household items.", loads: "About 4 pickup loads" },
  { key: "12", slug: "12-yard", mark: "12", unit: "YARD", quote: false, count: 5, title: "Compact cleanout", copy: "Between a 10 and a 15 when the pile is a bit more than a small cleanout. Confirm the container with the provider.", loads: "About 5 pickup loads" },
  { key: "15", slug: "15-yard", mark: "15", unit: "YARD", quote: true, count: 6, title: "Mixed household debris", copy: "Smaller renovations and mixed household debris when a 10-yard is tight.", loads: "About 6 pickup loads" },
  { key: "20", slug: "20-yard", mark: "20", unit: "YARD", quote: true, count: 8, title: "Several rooms & bulky items", copy: "A starting point for a larger cleanout with furniture and mixed household clutter.", loads: "About 8 pickup loads" },
  { key: "30", slug: "30-yard", mark: "30", unit: "YARD", quote: true, count: 12, title: "Whole-home & estate cleanouts", copy: "A size to ask about when multiple rooms hold substantial bulky household items.", loads: "About 12 pickup loads" },
  { key: "40", slug: "40-yard", mark: "40", unit: "YARD", quote: true, count: 16, title: "Large cleanouts", copy: "A size to ask about when the pile is too large for a 30-yard container.", loads: "About 16 pickup loads" },
  { key: "lowboy", slug: "10-yard-lowboy", mark: "10", unit: "YARD LOWBOY", quote: false, count: 2, title: "Heavy material", copy: "A shorter option for dense material such as concrete or block. Describe the material and ask the provider before you load.", loads: "About 2 pickup loads" },
] as const;

type SizeKey = (typeof SIZES)[number]["key"];

function Page() {
  const navigate = useNavigate();
  const [zip, setZip] = useState("");

  const start = (event: FormEvent | { preventDefault(): void }, chosen?: SizeKey) => {
    event.preventDefault();
    const zipSearch = zip.length === 5 ? { zip } : {};
    if (!chosen) {
      void navigate({ to: "/quote", search: { company: "", service: "house-cleanout", ...zipSearch } });
      return;
    }
    const item = SIZES.find((row) => row.key === chosen);
    if (!item || !item.quote) {
      if (item) void navigate({ to: "/dumpster-sizes/$yards", params: { yards: item.slug } });
      return;
    }
    void navigate({
      to: "/quote",
      search: { company: "", service: "house-cleanout", size: item.key, ...zipSearch },
    });
  };

  return (
    <div className="cleanout">
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <nav className="crumbs" aria-label="Breadcrumb">
              <a href="/">Home</a><span>/</span><a href="/services">Services</a><span>/</span><span>House cleanout</span>
            </nav>
            <p className="eyebrow"><span className="line" /> HOUSE CLEANOUT DUMPSTERS</p>
            <h1>Less clutter.<br />More room<br /><span>for life.</span></h1>
            <p className="hero-description">
              A garage, a few rooms, or a whole-home fresh start. Find a local dumpster provider for your cleanout, starting with your ZIP.
            </p>
            <form className="zip-panel" onSubmit={start}>
              <label htmlFor="hero-zip">Where is your cleanout?</label>
              <div className="zip-row">
                <input
                  id="hero-zip"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  maxLength={5}
                  required
                  pattern="[0-9]{5}"
                  placeholder="5-digit ZIP"
                  value={zip}
                  onChange={(event) => setZip(event.target.value.replace(/\D/g, "").slice(0, 5))}
                />
                <button className="btn" type="submit">Start my free quote</button>
              </div>
              <p className="zip-help">No payment details · No account required</p>
            </form>
            <a className="eyebrow" href="#sizes" style={{ marginTop: 19 }}>Not sure which size? Let’s find a starting point ↓</a>
          </div>
          <div className="hero-visual">
            <div className="photo-frame">
              <img className="hero-photo" src="/assets/images/dumpster-residential.jpg?v=3" alt="A roll-off dumpster at a residential cleanout" />
              <div className="photo-tag">YOUR SPACE. YOUR FRESH START.</div>
            </div>
            <div className="image-caption">
              <span className="caption-mark">↗</span>
              <div>
                <strong>A clearer home starts here.</strong>
                <span>Local referrals. A simpler next step.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="confidence">
        <div className="wrap confidence-grid">
          <div>Local provider referrals</div>
          <div>A free quote request</div>
          <div>Size guidance before you book</div>
        </div>
      </div>

      <section id="sizes" className="section">
        <div className="wrap">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="line" /> FIND YOUR STARTING SIZE</p>
              <h2>A little clearout.<br />Or a whole new chapter.</h2>
            </div>
            <p>Think about the space you’re clearing and the largest pieces. Your provider confirms the right container, weight limit, and placement.</p>
          </div>
          <div className="size-grid">
            {SIZES.map((item) => (
              <article key={item.key} className="size-card load-host">
                <div className="size-top">
                  <h3><span>{item.mark}</span> {item.unit}</h3>
                  {item.key === "20" ? <span className="size-label">START HERE</span> : null}
                </div>
                <LoadScene loads={item.count} />
                <h4>{item.title}</h4>
                <p>{item.copy}</p>
                <div className="capacity">{item.loads}*</div>
                <button className="size-button" type="button" onClick={(event) => start(event, item.key)}>Request this size</button>
              </article>
            ))}
          </div>
          <p className="size-advice">*Rough volume comparisons, not weight limits. Availability and accepted items vary by provider.</p>
        </div>
      </section>

      <section className="section process">
        <div className="wrap process-layout">
          <div>
            <p className="eyebrow"><span className="line" /> A SIMPLE NEXT STEP</p>
            <h2>From your ZIP<br />to a clearer home.</h2>
            <p>Yard Relay connects requests with listed local providers. You agree on the rental directly with the provider.</p>
            <button className="btn" type="button" onClick={(event) => start(event)} style={{ marginTop: 22 }}>Start my free quote</button>
          </div>
          <div className="steps">
            <article><span className="step-number">01</span><h3>Tell us your project</h3><p>Share your ZIP, what you’re clearing, and your preferred timing.</p></article>
            <article><span className="step-number">02</span><h3>Connect with a provider</h3><p>We review your request and may refer it to a relevant listed local provider.</p></article>
            <article><span className="step-number">03</span><h3>Confirm your rental</h3><p>The provider contacts you to discuss size, availability, and rental terms.</p></article>
          </div>
        </div>
      </section>

      <section id="materials" className="section">
        <div className="wrap">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="line" /> LOAD SMARTER</p>
              <h2>Know what goes in.<br />And what stays out.</h2>
            </div>
            <p>Describe your load before you request. The provider’s material policy decides what is accepted.</p>
          </div>
          <div className="material-grid">
            <article className="material-card">
              <span className="tiny-label">START YOUR LIST</span>
              <h3>Describe your load</h3>
              <p>Common household items to include in your quote request.</p>
              <ul><li>Furniture and shelving</li><li>Boxes and household clutter</li><li>Wood and non-hazardous debris</li><li>Items from your garage or attic</li></ul>
            </article>
            <article className="material-card">
              <span className="tiny-label">CONFIRM FIRST</span>
              <h3>Ask your provider</h3>
              <p>These may need separate disposal or carry additional charges.</p>
              <ul><li>Mattresses and upholstered items</li><li>Appliances and electronics</li><li>Tires and unusual bulky items</li><li>Concrete, dirt, or heavy material</li></ul>
            </article>
            <article className="material-card">
              <span className="tiny-label">SEPARATE DISPOSAL</span>
              <h3>Keep hazardous items out</h3>
              <p>Keep these separate from your household dumpster load.</p>
              <ul><li>Paint, chemicals, fuels, and oils</li><li>Batteries and propane tanks</li><li>Asbestos and medical waste</li><li>Fluorescent tubes</li></ul>
            </article>
          </div>
        </div>
      </section>

      <section className="section planning">
        <div className="wrap planning-grid">
          <div>
            <p className="eyebrow"><span className="line" /> BEFORE YOU REQUEST</p>
            <h2>A quick walk-through.<br />A better first quote.</h2>
            <p>You don’t need a perfect estimate. These three details help a provider understand the job.</p>
          </div>
          <div className="planning-list">
            <article><span>01</span><div><h3>Count the big pieces</h3><p>List sofas, tables, cabinets, and the rooms you’ll be clearing.</p></div></article>
            <article><span>02</span><div><h3>Separate the special items</h3><p>Flag mattresses, appliances, electronics, and anything hazardous.</p></div></article>
            <article><span>03</span><div><h3>Think about the driveway</h3><p>Note access, overhead obstacles, and where a container could sit.</p></div></article>
          </div>
        </div>
      </section>

      <section id="faq" className="section">
        <div className="wrap faq-grid">
          <div>
            <p className="eyebrow"><span className="line" /> GOOD QUESTIONS</p>
            <h2>A little clarity<br />before you clear out.</h2>
            <p>Still unsure? Include your question in the request so the provider can advise.</p>
          </div>
          <div>
            <details open>
              <summary>Is Yard Relay the dumpster rental company? <span>+</span></summary>
              <p>No. Yard Relay is a request and referral service. Rental agreements, pricing, and service terms are made directly with the provider.</p>
            </details>
            <details>
              <summary>What if I don’t know the right size? <span>+</span></summary>
              <p>Choose “Not sure” in the quote request and describe the rooms and largest pieces. The provider confirms the container.</p>
            </details>
            <details>
              <summary>How much will a house cleanout dumpster cost? <span>+</span></summary>
              <p>The provider quotes for your ZIP, size, material, and rental period. Yard Relay does not publish a price.</p>
            </details>
            <details>
              <summary>Does submitting a request reserve a dumpster? <span>+</span></summary>
              <p>No. A request starts a conversation. Availability and rental terms are confirmed with the provider.</p>
            </details>
          </div>
        </div>
      </section>

      <section className="closing">
        <div className="wrap closing-inner">
          <div>
            <p className="eyebrow">MAKE SPACE FOR WHAT’S NEXT</p>
            <h2>Your fresh start<br />is one step closer.</h2>
            <p>Tell us about your cleanout. No payment details or account required.</p>
          </div>
          <div>
            <button className="btn" type="button" onClick={(event) => start(event)}>Start my free quote</button>
            <a className="phone" href={`tel:${SUPPORT_PHONE_TEL}`}>Or call {SUPPORT_PHONE_LABEL}</a>
          </div>
        </div>
      </section>
    </div>
  );
}
