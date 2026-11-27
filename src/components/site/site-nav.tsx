import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLoaderData } from "@tanstack/react-router";
import { ChevronDown, CircleHelp, Hammer, Mail, MapPin, Truck } from "lucide-react";
import { StateShapeIcon } from "@/components/site/state-shape-icon";
import { ServiceGlyph, YardSizeIcon } from "@/components/site/ref-icons";
import { DIRECTORY_STATES, PROJECT_PAGES, SIZE_PAGES } from "@/lib/site-data";
import { rememberSearch } from "@/lib/zip-memory";
import { cn } from "@/lib/utils";

const triggerClass =
  "inline-flex items-center gap-1.5 text-sm font-bold underline-offset-4 transition-colors duration-200 hover:text-primary hover:underline";

function Flyout({
  icon,
  label,
  href,
  to,
  asButton = false,
  followClick = false,
  shut = false,
  onFollow,
  align = "start",
  wide = false,
  mega = false,
  open,
  onIntentOpen,
  onIntentClose,
  onToggle,
  children,
}: {
  icon?: ReactNode;
  label: string;
  href?: string;
  to?: string;
  /** Click only opens the panel. The page link stays inside the panel. */
  asButton?: boolean;
  /** Click follows the link. Hover still opens the panel. */
  followClick?: boolean;
  /** Hide the panel even while the pointer is still on the trigger. */
  shut?: boolean;
  onFollow?: () => void;
  align?: "start" | "end";
  wide?: boolean;
  mega?: boolean;
  open: boolean;
  onIntentOpen: () => void;
  onIntentClose: () => void;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      onIntentClose();
      rootRef.current?.querySelector<HTMLElement>("a,button")?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const links = Array.from(rootRef.current?.querySelectorAll<HTMLAnchorElement>(".nav-fly__card a") ?? []);
    if (links.length === 0) return;
    event.preventDefault();
    const current = links.findIndex((link) => link === document.activeElement);
    const next =
      event.key === "ArrowDown"
        ? (current + 1) % links.length
        : current <= 0
          ? links.length - 1
          : current - 1;
    links[next]?.focus();
  };

  const trigger = (
    <>
      {icon}
      {label}
      <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
    </>
  );

  return (
    <div
      ref={rootRef}
      className="nav-fly"
      data-open={open ? "true" : undefined}
      data-shut={shut ? "true" : undefined}
      onMouseEnter={onIntentOpen}
      onMouseLeave={onIntentClose}
      onKeyDown={onKeyDown}
    >
      {asButton ? (
        <button
          type="button"
          className={cn(triggerClass, "cursor-pointer border-0 bg-transparent p-0")}
          aria-expanded={open}
          aria-controls={panelId}
          aria-haspopup="true"
          onClick={onToggle}
        >
          {trigger}
        </button>
      ) : to ? (
        <Link
          to={to}
          className={triggerClass}
          activeProps={{ className: "text-primary" }}
          aria-expanded={open}
          aria-controls={panelId}
          aria-haspopup="true"
          onClick={(event) => {
            if (followClick) {
              onFollow?.();
              return;
            }
            if (!open) {
              event.preventDefault();
              onToggle();
            }
          }}
        >
          {trigger}
        </Link>
      ) : (
        <a
          href={href}
          className={triggerClass}
          aria-expanded={open}
          aria-controls={panelId}
          aria-haspopup="true"
          onClick={(event) => {
            if (!open) {
              event.preventDefault();
              onToggle();
            }
          }}
        >
          {trigger}
        </a>
      )}
      <div
        id={panelId}
        className={cn(
          "nav-fly__panel",
          mega && "nav-fly__panel--mega",
          !mega && wide && "nav-fly__panel--wide",
          !mega && !wide && align === "end" && "nav-fly__panel--end",
        )}
      >
        <div className={cn("nav-fly__card", !mega && wide && "nav-fly__card--wide")}>{children}</div>
      </div>
    </div>
  );
}

function PanelTitle({ title, note }: { title: string; note: string }) {
  return (
    <>
      <p className="mb-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">{title}</p>
      <p className="mb-3 text-sm text-muted-foreground">{note}</p>
    </>
  );
}

export function DesktopNavMenus() {
  const root = useLoaderData({ from: "__root__" }) as {
    states?: { slug: string; name: string; code: string; cityCount: number }[];
  };
  const counts = new Map((root.states ?? []).map((s) => [s.slug, s.cityCount]));
  const locationStates = DIRECTORY_STATES.map((state) => ({
    ...state,
    cityCount: counts.get(state.slug),
  }));
  const [openId, setOpenId] = useState<string | null>(null);
  const [locationsShut, setLocationsShut] = useState(false);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const pinned = useRef(false);

  const clearTimers = () => {
    if (openTimer.current) window.clearTimeout(openTimer.current);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
  };

  const intentOpen = (id: string) => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    // A panel is already open: switch immediately. Waiting here let the
    // previous item's mouseleave cancel the next open (ISS-P1).
    if (openId && openId !== id) {
      if (openTimer.current) {
        window.clearTimeout(openTimer.current);
        openTimer.current = null;
      }
      pinned.current = false;
      setOpenId(id);
      return;
    }
    if (openId === id) return;
    if (openTimer.current) window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => setOpenId(id), 80);
  };
  const intentClose = () => {
    if (pinned.current) return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      if (document.querySelector(".nav-fly:hover")) return;
      if (openTimer.current) {
        window.clearTimeout(openTimer.current);
        openTimer.current = null;
      }
      setOpenId(null);
    }, 140);
  };
  const closeNow = () => {
    clearTimers();
    pinned.current = false;
    setOpenId(null);
  };

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && !target.closest(".nav-fly")) closeNow();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") closeNow();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      clearTimers();
    };
  }, []);

  return (
    <ul className="flex items-center gap-7">
      <li>
      <Flyout
        icon={<Truck className="h-4 w-4 text-primary" aria-hidden="true" />}
        label="Sizes"
        href="/dumpster-sizes"
        mega
        open={openId === "sizes"}
        onIntentOpen={() => intentOpen("sizes")}
        onIntentClose={intentClose}
        onToggle={() => setOpenId((current) => (current === "sizes" ? null : "sizes"))}
      >
        <PanelTitle title="Sizes" note="Planning sizes only. Confirm the container and terms with the listed provider." />
        <ul className="grid grid-cols-2 gap-x-3 gap-y-2 lg:grid-cols-4">
          {SIZE_PAGES.map((size) => (
            <li key={size.slug}>
              <a
                href={`/dumpster-sizes/${size.slug}`}
                className="flex min-h-12 items-center gap-3 rounded-sm px-2 py-1.5 text-sm hover:bg-secondary hover:text-primary"
              >
                <span className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-sm bg-brand-soft text-primary">
                  <YardSizeIcon yards={size.yards} className="h-9 w-11" />
                </span>
                <span className="min-w-0">
                  <span className="block font-bold">{size.yards} yard</span>
                  <span className="mega-clamp block text-xs text-muted-foreground">{size.useCase}</span>
                  <span className="block text-xs text-muted-foreground">≈ {size.pickupLoads} pickup loads</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm font-bold">
          <a href="/dumpster-sizes" className="text-primary">
            Explore all sizes →
          </a>
          <a href="/quote" className="text-primary">
            Not sure which size? Help me choose →
          </a>
        </div>
      </Flyout>
      </li>
      <li>
      <Flyout
        icon={<Hammer className="h-4 w-4 text-primary" aria-hidden="true" />}
        label="Services"
        href="/services"
        mega
        open={openId === "services"}
        onIntentOpen={() => intentOpen("services")}
        onIntentClose={intentClose}
        onToggle={() => setOpenId((current) => (current === "services" ? null : "services"))}
      >
        <PanelTitle title="Projects" note="Pick a project type, then search a ZIP so the listing URL keeps that filter." />
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 lg:grid-cols-4">
          {PROJECT_PAGES.map((page) => (
            <li key={page.slug}>
              <a
                href={`/services/${page.slug}`}
                className="flex min-h-12 items-center gap-3 rounded-sm px-2 py-1.5 text-sm hover:bg-secondary hover:text-primary"
              >
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-brand-soft text-primary">
                  <ServiceGlyph slug={page.slug} className="h-6 w-6" />
                </span>
                <span className="min-w-0">
                  <span className="block font-bold">{page.title}</span>
                  <span className="mega-clamp block text-xs font-normal text-muted-foreground">{page.blurb}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm font-bold">
          <a href="/services" className="text-primary">
            Explore all services →
          </a>
          <a href="/quote" className="text-primary">
            Describe the job instead →
          </a>
        </div>
      </Flyout>
      </li>
      <li>
      <Flyout
        icon={<MapPin className="h-4 w-4 text-primary" aria-hidden="true" />}
        label="Locations"
        to="/dumpster-rental"
        followClick
        shut={locationsShut}
        mega
        open={openId === "locations"}
        onIntentOpen={() => {
          setLocationsShut(false);
          intentOpen("locations");
        }}
        onIntentClose={() => {
          setLocationsShut(false);
          intentClose();
        }}
        onFollow={() => {
          closeNow();
          setLocationsShut(true);
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        }}
        onToggle={() => {
          clearTimers();
          if (pinned.current && openId === "locations") {
            pinned.current = false;
            setOpenId(null);
            return;
          }
          pinned.current = true;
          setOpenId("locations");
        }}
      >
        <p className="mb-0.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-muted-foreground">Locations</p>
        <p className="mb-2 text-sm leading-5 text-muted-foreground">
          Browse listed cities by state, then confirm coverage with a ZIP on the state or city page.
        </p>
        <ul className="grid grid-cols-2 gap-x-2 gap-y-0 sm:grid-cols-4">
          {locationStates.map((state) => (
            <li key={state.slug}>
              <a
                href={`/dumpster-rental/${state.slug}`}
                className="flex min-h-9 items-center gap-2 rounded-sm px-1.5 py-0.5 hover:bg-secondary hover:text-primary"
                onClick={() => rememberSearch(state.name)}
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-primary">
                  <StateShapeIcon code={state.code} className="h-6 w-6" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold leading-5">
                    {state.code} · {state.name}
                  </span>
                  {state.cityCount != null ? (
                    <span className="block text-xs text-muted-foreground">
                      {state.cityCount.toLocaleString()} {state.cityCount === 1 ? "city" : "cities"}
                    </span>
                  ) : null}
                </span>
              </a>
            </li>
          ))}
        </ul>
        <Link to="/dumpster-rental" className="mt-2 inline-block border-t pt-2 text-sm font-bold text-primary">
          Explore all locations →
        </Link>
      </Flyout>
      </li>
      <li>
        <Link to="/faqs" className={triggerClass} activeProps={{ className: "text-primary" }}>
          <CircleHelp className="h-4 w-4 text-primary" aria-hidden="true" />
          FAQ
        </Link>
      </li>
      <li>
        <Link to="/contact" className={triggerClass} activeProps={{ className: "text-primary" }}>
          <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
          Contact
        </Link>
      </li>
    </ul>
  );
}
