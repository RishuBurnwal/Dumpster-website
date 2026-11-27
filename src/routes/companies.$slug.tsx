import { useEffect, useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Building2, MapPin, Globe, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hero } from "@/components/site/primitives";
import { DirectorySearchHeroSlot } from "@/components/site/directory-search-bar";
import { PlaceMap } from "@/components/site/place-map";
import { loadListingBySlug } from "@/lib/directory.server";
import { pinnedListingBySlug } from "@/lib/pinned-listings";
import { SUPPORT_PHONE_LABEL } from "@/lib/site-data";
import { readRememberedSearch } from "@/lib/zip-memory";

/**
 * Company profile, served from the DB of record.
 *
 * A loader (not a client fetch) is required so a missing slug is a real HTTP 404 — the same
 * notFound() path as a missing state or city — instead of a 200 “company not found” body.
 */
export const Route = createFileRoute("/companies/$slug")({
  validateSearch: (search: Record<string, unknown>): { area?: string } => {
    if (typeof search.area !== "string") return {};
    const area = search.area.trim().slice(0, 60);
    return area ? { area } : {};
  },
  loader: async ({ params }) => {
    const listing = await loadListingBySlug({ data: { slug: params.slug } });
    if (!listing) throw notFound();
    return listing;
  },
  head: ({ loaderData, params }) => ({
    meta: [
      { title: `${loaderData?.name ?? "Company Profile"} — Yard Relay` },
      { name: "description", content: `Provider profile for ${loaderData?.name ?? params.slug} on Yard Relay.` },
      { property: "og:title", content: `${loaderData?.name ?? "Company Profile"} — Yard Relay` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CompanyPage,
});

function CompanyPage() {
  const company = Route.useLoaderData();
  const { area: areaFromUrl } = Route.useSearch();
  const pinned = pinnedListingBySlug(company.slug) != null;
  const [areaFromSession, setAreaFromSession] = useState("");
  useEffect(() => {
    if (!areaFromUrl) setAreaFromSession(readRememberedSearch());
  }, [areaFromUrl]);
  const searched = areaFromUrl || areaFromSession;
  const place = pinned ? searched : [company.city, company.stateCode].filter(Boolean).join(", ");

  return (
    <>
      <Hero
        eyebrow="Company profile"
        title={company.name}
        extra={<DirectorySearchHeroSlot id="company-search" />}
      >
        <p>
          {place ? `Serving ${place}. ` : ""}
          {!pinned && company.zip ? `Based in ZIP ${company.zip}. ` : ""}
          Request a quote to confirm sizes, availability, and pricing.
        </p>
      </Hero>
      <section className="section-space">
        <div className="site-container grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div>
            <h2 className="text-2xl font-extrabold">Services and coverage</h2>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div className="rounded-lg border bg-card p-6">
                <Building2 className="text-primary" />
                <h3 className="mt-5 font-extrabold">Sizes offered</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {company.yards.length ? (
                    company.yards.map((y) => (
                      <span key={y} className="rounded-sm bg-secondary px-3 py-1 text-sm font-bold">
                        {y} yd
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">Contact for sizes</span>
                  )}
                </div>
              </div>
              <div className="rounded-lg border bg-card p-6">
                <MapPin className="text-primary" />
                <h3 className="mt-5 font-extrabold">Location</h3>
                <p className="mt-3 leading-7 text-muted-foreground">
                  {place || "Location not listed"}
                  {!pinned && company.zip ? ` — ${company.zip}` : ""}
                </p>
              </div>
            </div>

            {/* Contact details are shown as DATA, not as links: no anchor on the website, no
                `tel:`, and no "report this listing" referral. The owner asked for the figures
                themselves so a visitor can read or copy them and decide, without the page sending
                them anywhere. Email and phone are "Not listed" for every listing today because the
                directory holds no contact data for them at all -- see memory N-012. They are laid
                out here so they appear the moment that data exists, rather than being invented. */}
            <div className="mt-8 rounded-lg border bg-card p-6">
              <h3 className="font-extrabold">Contact details</h3>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="flex items-center gap-2 font-bold">
                    <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
                    Email
                  </dt>
                  <dd className="mt-1 break-words text-muted-foreground">Not listed</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-2 font-bold">
                    <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                    Phone
                  </dt>
                  <dd className="mt-1 break-words text-muted-foreground">Not listed</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-2 font-bold">
                    <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
                    Website
                  </dt>
                  <dd className="mt-1 break-words text-muted-foreground">
                    {company.website || "Not listed"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <aside className="h-fit space-y-5 lg:sticky lg:top-6">
            {(pinned ? Boolean(place) : Boolean(company.stateCode)) ? (
              <PlaceMap query={place || company.name} zoom={13} />
            ) : null}
            <div className="rounded-lg border bg-card p-6 card-shadow">
            {/* Listed businesses have no published phone number (contact data was excluded from
                the import), so every profile shows the Yard Relay support line. It is printed
                rather than linked: the owner asked this page to carry no hyperlinks, and a `tel:`
                is one. The number is still in the header and the footer as a live link. */}
            <div className="mb-6 rounded-lg border border-primary/30 bg-brand-soft p-4">
              <p className="text-xs font-extrabold uppercase tracking-wide text-primary">
                Questions? Call Yard Relay
              </p>
              <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-base font-extrabold text-primary">
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{SUPPORT_PHONE_LABEL}</span>
              </p>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                Request and referral support. Rental agreements are made directly with the provider.
              </p>
            </div>
            <p className="text-sm font-bold text-muted-foreground">Interested in this listing?</p>
            <h2 className="mt-2 text-2xl font-extrabold">Request a direct quote</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              The provider name will be attached to your request. Availability and a response are
              not guaranteed.
            </p>
            <Button asChild className="mt-6 w-full">
              <Link to="/quote" search={{ company: company.slug }}>
                Request a Quote
              </Link>
            </Button>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
