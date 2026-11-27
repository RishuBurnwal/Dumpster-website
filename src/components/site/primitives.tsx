import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { formatLocation, type Listing, type QueryKind } from "@/lib/directory";
import { faqs, PROJECT_PAGES, SIZE_PAGES } from "@/lib/site-data";
import { LoadScene } from "@/components/site/load-scene";
import { ServiceGlyph } from "@/components/site/ref-icons";

export const fieldClass = "space-y-2";
export const labelClass = "block text-sm font-bold text-foreground";
export const selectClass =
  "h-12 w-full rounded-sm border border-input bg-card px-3 text-base text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The brand lockup, with the casual copy/save routes switched off.
 *
 * `draggable={false}` stops drag-to-desktop saves, `select-none` stops drag-to-select, and
 * `onContextMenu` suppresses the right-click "Save image as..." menu. This is a speed bump, NOT real
 * protection: anyone can still fetch the file directly, use devtools, or screenshot it. A browser
 * cannot prevent that, so the asset is treated as visible-but-not-casually-copyable only.
 */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <img
      src="/assets/images/yard-relay-logo.png?v=3"
      alt="Yard Relay"
      width={439}
      height={100}
      fetchPriority="high"
      decoding="async"
      draggable={false}
      onContextMenu={(e) => e.preventDefault()}
      className={`select-none ${className ?? ""}`}
    />
  );
}

export function PageIntro({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="banner-surface border-b">
      <div className="hero-copy site-container py-14 sm:py-20">
        {eyebrow && (
          <p className="mb-4 inline-flex items-center gap-3 text-sm font-extrabold uppercase tracking-wide text-primary">
            <span className="gold-dash" aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h1 className="max-w-4xl text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
        <div className="mt-5 max-w-2xl text-lg leading-8 text-muted-foreground">{children}</div>
      </div>
    </section>
  );
}

/**
 * Full-width photographic hero, matching the reference site's banner treatment: a wide photo with
 * a dark gradient and light text on top. Uses `/assets/images/hero-banner.jpg?v=3` via `.hero-surface`.
 */
export function Hero({
  eyebrow,
  title,
  children,
  extra,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <section className="hero-surface border-b">
      <div className="hero-copy site-container pb-14 pt-24 sm:pb-16 sm:pt-28">
        {eyebrow && (
          <p className="mb-4 inline-flex items-center gap-3 text-sm font-extrabold uppercase tracking-wide text-white/90">
            <span className="gold-dash" aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h1 className="max-w-4xl text-4xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-5xl">
          {title}
        </h1>
        {children && (
          <div className="mt-5 max-w-2xl text-lg leading-8 text-white/90">{children}</div>
        )}
        {extra}
      </div>
    </section>
  );
}

/** Listings column + map/sidebar. `items-start` so the sidebar does not stretch with the cards. */
export function DirectorySplit({
  children,
  sidebar,
  sidebarFirst = false,
}: {
  children: ReactNode;
  sidebar: ReactNode;
  /** Search + map on the left, listings on the right (city/state pages). */
  sidebarFirst?: boolean;
}) {
  const cols = sidebarFirst
    ? "lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]"
    : "lg:grid-cols-[minmax(0,1fr)_18.5rem] xl:grid-cols-[minmax(0,1fr)_22rem]";
  const aside = (
    <aside
      className={`h-fit w-full min-w-0 lg:sticky lg:top-24 ${sidebarFirst ? "relative z-30 space-y-4" : ""}`}
    >
      {sidebar}
    </aside>
  );
  const main = <div className="min-w-0">{children}</div>;
  return (
    <div className={`site-container grid items-start gap-8 ${cols}`}>
      {sidebarFirst ? (
        <>
          {aside}
          {main}
        </>
      ) : (
        <>
          {main}
          {aside}
        </>
      )}
    </div>
  );
}

/**
 * Text beside a photo, the pattern the reference site uses for its "Own a trailer?" band.
 * `flip` puts the photo on the left on wide screens.
 */
export function ImageSplit({
  image,
  alt,
  eyebrow,
  title,
  copy,
  flip,
}: {
  image: string;
  alt: string;
  eyebrow?: string;
  title: string;
  copy: string;
  flip?: boolean;
}) {
  return (
    <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
      <div
        className={`overflow-hidden rounded-sm border card-shadow ${flip ? "lg:order-first" : "lg:order-last"}`}
      >
        <img
          src={image}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          className="photo-pan aspect-[16/10] w-full object-cover transition-transform duration-700 ease-out hover:scale-105"
        />
      </div>
      <div className="rise-in">
        {eyebrow && (
          <p className="mb-3 inline-flex items-center gap-3 text-sm font-extrabold uppercase text-primary">
            <span className="gold-dash" aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h3 className="text-2xl font-extrabold leading-tight sm:text-3xl">{title}</h3>
        <p className="mt-4 text-lg leading-8 text-muted-foreground">{copy}</p>
      </div>
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  copy,
}: {
  eyebrow?: string;
  title: string;
  copy?: string;
}) {
  return (
    <div className="mb-10 max-w-2xl">
      {eyebrow && (
        <p className="mb-3 inline-flex items-center gap-3 text-sm font-extrabold uppercase text-primary">
          <span className="gold-dash" aria-hidden="true" />
          {eyebrow}
        </p>
      )}
      <h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
      {copy && <p className="mt-4 text-lg leading-8 text-muted-foreground">{copy}</p>}
    </div>
  );
}

/**
 * One listing card. `kind` is the query shape, and it decides which location fields appear:
 *
 *   zip / other -> "40202, Louisville, KY, United States"
 *   city        -> "Louisville, KY, United States"   (no ZIP)
 *   state       -> the caller renders state cards via `StateCard` instead
 *
 * The ZIP is printed as-is from the API string, so a leading zero ("01001") survives.
 */
export function CompanyCard({
  company,
  kind = "other",
  locationText,
}: {
  company: Listing;
  kind?: QueryKind;
  /** Replaces the location badge. Used by pinned cards to show the visitor's search text. */
  locationText?: string;
}) {
  const location = locationText ?? formatLocation(company, kind);
  const showZip = !locationText && kind !== "city" && company.zip;
  const photos = [
    "/assets/images/dumpster-residential.jpg?v=3",
    "/assets/images/dumpster-construction.jpg?v=3",
    "/assets/images/dumpster-delivery.jpg?v=3",
    "/assets/images/dumpster-hauler.jpg?v=3",
  ];
  let n = 0;
  for (const ch of company.slug) n += ch.charCodeAt(0);
  const photo = photos[n % photos.length];
  return (
    <article className="edge-card group flex h-full flex-col overflow-hidden rounded-sm border bg-card card-shadow transition-shadow duration-300 ease-out hover:shadow-[0_22px_48px_color-mix(in_oklab,var(--color-foreground)_14%,transparent)]">
      <Link
        to="/companies/$slug"
        params={{ slug: company.slug }}
        {...(locationText ? { search: { area: locationText } } : {})}
        aria-label={`View ${company.name}`}
        className="relative block overflow-hidden"
      >
        <img
          src={photo}
          alt=""
          className="photo-pan h-44 w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
        />
        {location ? (
          <p className="pointer-events-none absolute bottom-3 left-3 right-3 truncate rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
            {location}
          </p>
        ) : null}
      </Link>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
      {/* The name IS the link to the company's own page -- that is where a visitor expects a
          heading to take them, so the whole title is the target, not a separate "details" control. */}
      <h3 className="text-lg font-extrabold leading-snug sm:text-xl">
        <Link
          to="/companies/$slug"
          params={{ slug: company.slug }}
          {...(locationText ? { search: { area: locationText } } : {})}
          className="rounded-sm underline-offset-4 hover:text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {company.name}
        </Link>
      </h3>
      {showZip && <p className="mt-2 text-sm text-muted-foreground">ZIP {company.zip}</p>}
      {company.yards.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {/* These read as buttons and now behave like them: choosing a size carries it into the
              quote request, instead of looking interactive while doing nothing. */}
          {company.yards.map((y) => (
            <Link
              key={y}
              to="/quote"
              search={{ company: company.slug, size: String(y) }}
              className="inline-flex h-8 shrink-0 items-center rounded-sm border border-transparent bg-secondary px-2.5 text-xs font-bold leading-none transition-colors hover:border-primary hover:bg-brand-soft hover:text-primary"
              aria-label={`Request a ${y} yard dumpster from ${company.name}`}
            >
              {y} yd
            </Link>
          ))}
        </div>
      )}
      <div className="mt-auto pt-5">
      <Button asChild className="w-full">
        <Link to="/quote" search={{ company: company.slug }}>
          Get quote <ArrowRight />
        </Link>
      </Button>
      </div>
      </div>
    </article>
  );
}

/**
 * A state-level result. The query was the state itself, so the card names the FULL state and never
 * the 2-letter abbreviation, and shows how many listed companies serve it.
 */
export function StateCard({
  stateName,
  country,
  count,
  onSelect,
}: {
  stateName: string;
  country: string;
  count: number;
  /** Shows this state's individual companies. Absent when the card is not interactive. */
  onSelect?: () => void;
}) {
  return (
    <article className="edge-card flex h-full flex-col rounded-sm border bg-card p-5 card-shadow transition-shadow duration-300 ease-out sm:p-6">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-md bg-brand-soft text-primary">
        <MapPin aria-hidden="true" />
      </div>
      <p className="text-xs font-bold uppercase leading-5 text-muted-foreground">{country}</p>
      <h3 className="mt-2 text-lg font-extrabold leading-snug sm:text-xl">{stateName}</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        {count} listed {count === 1 ? "company" : "companies"}
      </p>
      {onSelect && (
        <Button
          type="button"
          variant="link"
          className="mt-4 h-auto justify-start p-0"
          onClick={onSelect}
        >
          View companies <ArrowRight />
        </Button>
      )}
    </article>
  );
}

export function FaqList({
  limit,
  items: custom,
}: {
  limit?: number;
  items?: readonly { q: string; a: string }[];
}) {
  const items = custom ?? (limit ? faqs.slice(0, limit) : faqs);
  return (
    <Accordion type="single" collapsible className="border-t">
      {items.map((item, index) => (
        <AccordionItem key={item.q} value={`faq-${index}`}>
          <AccordionTrigger className="py-6 text-left text-base font-bold no-underline hover:no-underline">
            {item.q}
          </AccordionTrigger>
          <AccordionContent className="max-w-3xl pb-6 text-base leading-7 text-muted-foreground">
            {item.a}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function SizePreviewCard({
  size,
  showImage = false,
}: {
  size: (typeof SIZE_PAGES)[number];
  showImage?: boolean;
}) {
  return (
    <a
      href={`/dumpster-sizes/${size.slug}`}
      className="edge-card group load-host flex h-full flex-col items-center overflow-hidden rounded-sm border bg-card p-5 text-center card-shadow transition-colors hover:border-primary"
    >
      {showImage ? (
        <div className="-mx-5 -mt-5 mb-4 w-[calc(100%+2.5rem)] overflow-hidden">
          <img
            src={size.image}
            alt={`${size.title} roll-off container`}
            loading="lazy"
            decoding="async"
            className="photo-pan aspect-[16/9] w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
          />
        </div>
      ) : null}
      <LoadScene loads={size.pickupLoads} />
      <p className="font-display text-4xl font-semibold text-primary">{size.yards}</p>
      <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-primary">
        {size.slug.includes("lowboy") ? "lowboy" : "yard"}
      </p>
      <h3 className="mt-2 font-display text-lg font-semibold">{size.title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{size.useCase}</p>
      <p className="mt-2 text-xs font-bold text-muted-foreground">≈ {size.pickupLoads} pickup loads</p>
      <p className="mt-3 text-sm font-bold text-primary">Explore this size →</p>
    </a>
  );
}

export function SizeCompareBoard({ current }: { current?: string }) {
  return (
    <ul className="grid gap-3">
      {SIZE_PAGES.map((size) => {
        const yards = Number(size.yards) || 10;
        const viewing = size.slug === current;
        return (
          <li key={size.slug}>
            <a
              href={`/dumpster-sizes/${size.slug}`}
              className={`block rounded-sm border bg-card p-4 ${viewing ? "border-primary ring-1 ring-primary" : "hover:border-primary"}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-extrabold">{size.title}</span>
                {viewing ? <span className="text-xs font-bold text-primary">You are viewing</span> : null}
              </span>
              <span className="mt-3 block h-2 overflow-hidden rounded-sm bg-secondary">
                <span
                  className="block h-full rounded-sm bg-primary"
                  style={{ width: `${Math.max(8, (yards / 40) * 100)}%` }}
                />
              </span>
              <span className="mt-2 block text-xs text-muted-foreground">
                {size.useCase} · about {size.pickupLoads} pickup loads
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function ServicePreviewCard({ service }: { service: (typeof PROJECT_PAGES)[number] }) {
  return (
    <a
      href={`/services/${service.slug}`}
      className="edge-card flex h-full flex-col rounded-sm border bg-card p-5 card-shadow transition-colors hover:border-primary"
    >
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-sm bg-brand-soft text-primary">
        <ServiceGlyph slug={service.slug} />
      </span>
      <h3 className="mt-4 font-display text-lg font-semibold">{service.title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{service.blurb}</p>
    </a>
  );
}

export function QuoteBand() {
  return (
    <section className="quote-band text-primary-foreground">
      <div className="site-container grid gap-8 py-14 sm:grid-cols-[1fr_auto] sm:items-center">
        <div>
          <h2 className="text-3xl font-extrabold">
            <span className="mb-4 block">
              <span className="gold-dash" aria-hidden="true" />
            </span>
            Ready to clear the way?
          </h2>
          <p className="mt-3 max-w-2xl text-primary-foreground/80">
            Tell us about your project. No payment details or customer account required.
          </p>
          <ul className="mt-5 grid gap-2 text-sm text-primary-foreground/80 sm:grid-cols-3">
            <li>ZIP and placement notes</li>
            <li>Material and a rough amount</li>
            <li>Preferred timing</li>
          </ul>
        </div>
        <Button asChild size="lg" className="cta-glow">
          <Link to="/quote" search={{ company: "" }}>
            Get Your Free Quote <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}

export function Checklist({ items }: { items: string[] }) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item} className="flex gap-3 leading-7">
          <Check className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
