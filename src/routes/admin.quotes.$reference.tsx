import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Hash,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiClientError, listLeads, type Lead } from "@/lib/staff-api";

export const Route = createFileRoute("/admin/quotes/$reference")({
  head: () => ({
    meta: [
      { title: "Quote request — Yard Relay" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: QuoteDetail,
});

/**
 * One quote request, rendered from the database.
 *
 * Every field comes from the stored row rather than from anything cached in the browser, so this page
 * is a faithful view of what was actually submitted -- which is what makes it usable as the record of
 * a request when someone asks about it later.
 */
function QuoteDetail() {
  const { reference } = useParams({ from: "/admin/quotes/$reference" });
  const [lead, setLead] = useState<Lead | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    listLeads()
      .then((r) => {
        if (!live) return;
        const found = r.leads.find((l) => l.reference === reference) ?? null;
        setLead(found);
        setState(found ? "ready" : "missing");
      })
      .catch((err: unknown) => {
        if (!live) return;
        setError(err instanceof ApiClientError ? err.message : "Could not load this request.");
        setState("error");
      });
    return () => {
      live = false;
    };
  }, [reference]);

  if (state === "loading") {
    return (
      <section className="section-space">
        <div className="site-container flex items-center gap-3 text-muted-foreground">
          <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading request…
        </div>
      </section>
    );
  }

  if (state === "missing" || state === "error" || !lead) {
    return (
      <section className="section-space">
        <div className="site-container max-w-2xl">
          <h1 className="text-2xl font-extrabold">Request not found</h1>
          <p className="mt-3 text-muted-foreground">
            {error || `No quote request has the reference ${reference}.`}
          </p>
          <Link to="/admin" className="mt-6 inline-block font-bold text-primary hover:underline">
            Back to the dashboard
          </Link>
        </div>
      </section>
    );
  }

  const place = [lead.city, lead.stateCode].filter(Boolean).join(", ") || lead.zip;
  const submitted = new Date(lead.createdAt);

  return (
    <section className="section-space">
      <div className="site-container max-w-3xl">
        <Link
          to="/admin"
          className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> All quote requests
        </Link>

        <header className="mt-5 rounded-lg border bg-card p-6 card-shadow">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            <Hash className="h-3.5 w-3.5" aria-hidden="true" /> Reference
          </p>
          <h1 className="mt-1 break-all font-mono text-2xl font-extrabold">{lead.reference}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Submitted{" "}
            <time dateTime={lead.createdAt}>
              {Number.isNaN(submitted.getTime()) ? lead.createdAt : submitted.toLocaleString()}
            </time>
          </p>
          <span className="mt-4 inline-block rounded-full border px-3 py-1 text-xs font-bold">
            {lead.status.replace(/_/g, " ")}
          </span>
        </header>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Card icon={<ClipboardList className="h-5 w-5" />} title="What was requested">
            <Row label="Project" value={lead.projectCode} />
            <Row label="Debris" value={lead.debrisCode} />
            <Row
              label="Container size"
              value={lead.sizeCode ? `${lead.sizeCode} yard` : "Not sure"}
            />
            <Row
              icon={<Truck className="h-3.5 w-3.5" />}
              label="For provider"
              value={lead.companyName ?? lead.companySlug ?? "Any listed provider"}
            />
          </Card>

          <Card icon={<MapPin className="h-5 w-5" />} title="Where">
            <Row label="City" value={place} />
            <Row label="State" value={lead.stateName ?? lead.stateCode ?? "—"} />
            <Row label="ZIP" value={lead.zip} />
          </Card>

          <Card icon={<CalendarDays className="h-5 w-5" />} title="When">
            <Row label="Timing" value={lead.timing} />
            <Row label="Preferred date" value={lead.requestedDate ?? "No specific date"} />
            <Row
              label="Rental days"
              value={lead.rentalDays ? String(lead.rentalDays) : "Not stated"}
            />
          </Card>

          <Card icon={<CheckCircle2 className="h-5 w-5" />} title="How to reply">
            <Row label="Name" value={lead.contactName ?? "Not given"} />
            <Row
              icon={<Mail className="h-3.5 w-3.5" />}
              label="Email"
              value={
                lead.contactEmail ? (
                  <a className="text-primary hover:underline" href={`mailto:${lead.contactEmail}`}>
                    {lead.contactEmail}
                  </a>
                ) : (
                  "Not given"
                )
              }
            />
            <Row
              icon={<Phone className="h-3.5 w-3.5" />}
              label="Phone"
              value={
                lead.contactPhone ? (
                  <a className="text-primary hover:underline" href={`tel:${lead.contactPhone}`}>
                    {lead.contactPhone}
                  </a>
                ) : (
                  "Not given"
                )
              }
            />
            <Row label="Prefers" value={lead.preferredContact ?? "Not stated"} />
          </Card>
        </div>

        {lead.notes && (
          <div className="mt-4 rounded-lg border bg-card p-6">
            <h2 className="font-extrabold">Visitor notes</h2>
            <p className="mt-2 whitespace-pre-wrap leading-7 text-muted-foreground">{lead.notes}</p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          {lead.contactEmail && (
            <Button asChild>
              <a
                href={`mailto:${lead.contactEmail}?subject=Your%20quote%20request%20${lead.reference}`}
              >
                <Mail /> Email this visitor
              </a>
            </Button>
          )}
          {lead.companySlug && (
            <Button variant="outline" asChild>
              <Link to="/companies/$slug" params={{ slug: lead.companySlug }}>
                <Building2 /> Open provider page
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/quote">
              <Clock /> Start a matching request
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function Card({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <h2 className="flex items-center gap-2 font-extrabold">
        <span className="text-primary" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h2>
      <dl className="mt-4 grid gap-3">{children}</dl>
    </div>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon?: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {icon}
        {label}
      </dt>
      <dd className="text-right text-sm font-bold">{value}</dd>
    </div>
  );
}
