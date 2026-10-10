import { useEffect, useState } from "react";
import { Link, useLoaderData } from "@tanstack/react-router";
import { CircleHelp, Hammer, Mail, MapPin, Menu, Phone, Truck, X } from "lucide-react";
import { ServiceGlyph } from "@/components/site/ref-icons";
import { StateShapeIcon } from "@/components/site/state-shape-icon";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { BrandLogo } from "@/components/site/primitives";
import { DesktopNavMenus } from "@/components/site/site-nav";
import {
  DIRECTORY_STATES,
  MAJOR_CITIES,
  PROJECT_PAGES,
  SIZE_PAGES,
  SUPPORT_PHONE_LABEL,
  SUPPORT_PHONE_TEL,
} from "@/lib/site-data";

export function SiteShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("nav-lock", open);
    return () => document.body.classList.remove("nav-lock");
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen w-full max-w-full min-w-0">
      <a
        href="#main-content"
        className="fixed left-3 top-3 z-[100] -translate-y-[200%] rounded-md bg-foreground px-4 py-3 font-bold text-background transition-transform focus:translate-y-0"
      >
        Skip to content
      </a>
      <header
        data-scrolled={scrolled ? "true" : undefined}
        className="site-header relative sticky top-0 isolate z-[60] overflow-visible border-b bg-card text-foreground after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-primary"
      >
        <div className="grid min-h-[calc(70px-1px)] w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 overflow-visible px-4 sm:gap-4 sm:px-6 lg:px-[50px]">
          <div className="flex min-w-0 items-center">
            <Link to="/" className="flex min-w-0 items-center font-extrabold">
              <span className="flex h-[2.75rem] w-[8.25rem] shrink-0 items-center overflow-hidden sm:h-[3.5rem] sm:w-[10.5rem]">
                <BrandLogo className="h-full w-full object-contain object-left" />
              </span>
              <span className="sr-only">Yard Relay</span>
            </Link>
          </div>
          <div className="flex min-w-0 items-center justify-end gap-1 sm:gap-4">
            <nav aria-label="Main navigation" className="hidden items-center gap-7 overflow-visible xl:flex">
              <DesktopNavMenus />
              <Link
                to="/faqs"
                className="inline-flex items-center gap-1.5 text-sm font-bold transition-colors duration-200 hover:text-primary"
                activeProps={{ className: "text-primary" }}
              >
                <CircleHelp className="h-4 w-4 text-primary" aria-hidden="true" />
                FAQ
              </Link>
              <Link
                to="/contact"
                className="inline-flex items-center gap-1.5 text-sm font-bold transition-colors duration-200 hover:text-primary"
                activeProps={{ className: "text-primary" }}
              >
                <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
                Contact
              </Link>
              <Button asChild className="h-10">
                <Link to="/quote" search={{ company: "" }}>
                  Get a Quote
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-10 shrink-0 border-primary text-primary hover:bg-primary hover:text-primary-foreground">
                <a href={`tel:${SUPPORT_PHONE_TEL}`} aria-label={`Call ${SUPPORT_PHONE_LABEL}`}>
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Call {SUPPORT_PHONE_LABEL}</span>
                </a>
              </Button>
            </nav>
            <Button
              asChild
              variant="outline"
              className="h-10 shrink-0 border-primary px-2.5 text-primary hover:bg-primary hover:text-primary-foreground xl:hidden sm:px-4"
            >
              <a href={`tel:${SUPPORT_PHONE_TEL}`} aria-label={`Call ${SUPPORT_PHONE_LABEL}`}>
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">{SUPPORT_PHONE_LABEL}</span>
                <span className="hidden sm:inline">Call {SUPPORT_PHONE_LABEL}</span>
              </a>
            </Button>
            <Button
              variant="ghost"
              className="shrink-0 xl:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X /> : <Menu />}
              <span className="ml-1 hidden text-sm font-bold sm:inline">{open ? "Close" : "Menu"}</span>
            </Button>
          </div>
        </div>
        {open ? (
          <>
            <button
              type="button"
              className="fixed inset-0 z-[65] bg-black/40 xl:hidden"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
            />
            <nav
              aria-label="Mobile navigation"
              className="site-drawer fixed inset-y-0 right-0 z-[70] flex w-full max-w-md flex-col bg-card xl:hidden"
            >
              <div className="flex items-center justify-between border-b px-4 py-4">
                <p className="font-extrabold">Menu</p>
                <Button variant="ghost" size="icon" aria-label="Close menu" onClick={() => setOpen(false)}>
                  <X />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-2">
                <Accordion type="single" collapsible>
                  <AccordionItem value="sizes">
                    <AccordionTrigger className="min-h-11 text-base font-bold">
                      <span className="inline-flex items-center gap-2">
                        <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
                        Sizes
                      </span>
                    </AccordionTrigger>
                    <AccordionContent>
                      <ul className="space-y-1 pb-2">
                        {SIZE_PAGES.map((size) => (
                          <li key={size.slug}>
                            <a href={`/dumpster-sizes/${size.slug}`} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 px-1">
                              <Truck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                              {size.yards} yard — {size.useCase}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="services">
                    <AccordionTrigger className="min-h-11 text-base font-bold">
                      <span className="inline-flex items-center gap-2">
                        <Hammer className="h-4 w-4 text-primary" aria-hidden="true" />
                        Services
                      </span>
                    </AccordionTrigger>
                    <AccordionContent>
                      <ul className="space-y-1 pb-2">
                        {PROJECT_PAGES.map((page) => (
                          <li key={page.slug}>
                            <a href={`/services/${page.slug}`} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 px-1">
                              <span className="text-primary">
                                <ServiceGlyph slug={page.slug} />
                              </span>
                              {page.title}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="locations">
                    <AccordionTrigger className="min-h-11 text-base font-bold">
                      <span className="inline-flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                        Locations
                      </span>
                    </AccordionTrigger>
                    <AccordionContent>
                      <ul className="max-h-80 space-y-1 overflow-y-auto pb-2">
                        {DIRECTORY_STATES.map((state) => (
                          <li key={state.slug}>
                            <a
                              href={`/dumpster-rental/${state.slug}`}
                              onClick={() => setOpen(false)}
                              className="flex min-h-11 items-center gap-2 px-1"
                            >
                              <StateShapeIcon code={state.code} className="h-5 w-5 shrink-0 text-primary" />
                              {state.name}
                            </a>
                          </li>
                        ))}
                      </ul>
                      <a href="/dumpster-rental" onClick={() => setOpen(false)} className="inline-block py-2 text-sm font-bold text-primary">
                        Explore all locations →
                      </a>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
                <Link to="/faqs" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 font-bold">
                  <CircleHelp className="h-4 w-4 text-primary" aria-hidden="true" />
                  FAQ
                </Link>
                <Link to="/contact" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 font-bold">
                  <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
                  Contact
                </Link>
              </div>
              <div className="grid gap-2 border-t p-4">
                <Button asChild>
                  <Link to="/quote" search={{ company: "" }} onClick={() => setOpen(false)}>
                    Get a Quote
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <a href={`tel:${SUPPORT_PHONE_TEL}`} onClick={() => setOpen(false)}>
                    Call {SUPPORT_PHONE_LABEL}
                  </a>
                </Button>
              </div>
            </nav>
          </>
        ) : null}
      </header>
      <main id="main-content" className="w-full min-w-0 max-w-full">
        {children}
      </main>
      <Footer />
    </div>
  );
}

function Footer() {
  const root = useLoaderData({ from: "__root__" }) as {
    states?: { slug: string; name: string; code: string; cityCount: number }[];
  };
  const counts = new Map((root.states ?? []).map((state) => [state.slug, state]));
  const states = DIRECTORY_STATES.map((state) => ({
    ...state,
    cityCount: counts.get(state.slug)?.cityCount ?? 0,
  }));
  const listedCities = states.reduce((sum, state) => sum + state.cityCount, 0);
  return (
    <footer className="bg-footer text-footer-foreground">
      <div className="site-container grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <Link to="/" className="inline-block rounded-md bg-card px-3 py-2">
            <BrandLogo className="h-[3.5rem] w-auto" />
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-6 text-footer-foreground/70">
            A request and referral service for dumpster quotes from listed local providers.
          </p>
          <Button asChild className="mt-5">
            <Link to="/quote" search={{ company: "" }}>
              Get a Quote
            </Link>
          </Button>
        </div>
        <FooterColumn
          title="Site"
          links={[
            ["Services", "/services"],
            ["Locations", "/dumpster-rental"],
            ["How pricing works", "/dumpster-rental-prices"],
            ["About", "/about"],
            ["FAQ", "/faqs"],
            ["Contact", "/contact"],
            ["Privacy", "/privacy"],
          ]}
        />
        <FooterColumn title="Sizes" links={SIZE_PAGES.map((size) => [size.title, `/dumpster-sizes/${size.slug}`])} />
        <div>
          <h2 className="text-sm font-extrabold uppercase">Major cities</h2>
          <ul className="mt-4 space-y-3">
            {MAJOR_CITIES.map((city) => (
              <li key={city.href}>
                <a href={city.href} className="text-sm text-footer-foreground/70 hover:text-footer-foreground">
                  {city.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <nav className="footer-areas" aria-labelledby="footer-areas-title">
        <div className="footer-areas__head">
          <h2 id="footer-areas-title" className="footer-areas__title">
            Service areas
          </h2>
          <p className="footer-areas__note">Listed {listedCities.toLocaleString()} cities</p>
          <a href="/dumpster-rental" className="footer-areas__find">
            Find your city →
          </a>
        </div>
        <ul className="footer-areas__grid">
          {states.map((state) => (
            <li key={state.slug}>
              <a href={`/dumpster-rental/${state.slug}`} className="footer-area">
                <span className="footer-area__name">{state.name}</span>
                <span className="footer-area__count">
                  {state.cityCount.toLocaleString()}
                  <span className="sr-only"> cities</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="site-container flex flex-wrap gap-x-5 gap-y-2 border-t border-footer-foreground/20 py-5 text-sm text-footer-foreground/70">
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/accessibility">Accessibility</Link>
        <Link to="/privacy/request">Privacy request</Link>
        <a href="/prohibited-materials">Prohibited materials</a>
        <Link to="/privacy">Privacy settings</Link>
      </div>
      <div className="site-container border-t border-footer-foreground/20 py-6 text-sm text-footer-foreground/65">
        <p>
          Yard Relay is a request and referral service, not a dumpster rental company. Rental
          agreements are made directly with providers.
        </p>
        <p className="mt-3">© 2026 Yard Relay. All rights reserved.</p>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: readonly (readonly [string, string])[];
}) {
  return (
    <div>
      <h2 className="text-sm font-extrabold uppercase">{title}</h2>
      <ul className="mt-4 space-y-3">
        {links.map(([label, to]) => (
          <li key={to}>
            <a href={to} className="text-sm text-footer-foreground/70 hover:text-footer-foreground">
              {label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
