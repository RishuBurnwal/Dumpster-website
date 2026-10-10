import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BadgeCheck,
  Ban,
  Building2,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Clock,
  Inbox,
  KeyRound,
  LoaderCircle,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Undo2,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fieldClass, labelClass } from "@/components/site/primitives";
import {
  addLeadNote,
  ApiClientError,
  bootstrapAdmin,
  changePassword,
  createStaffUser,
  deleteLeadNote,
  listLeadNotes,
  listLeads,
  listStaffUsers,
  setLeadDeleted,
  setLeadStatus,
  staffLogin,
  staffLogout,
  staffMe,
  staffMfa,
  updateLeadContact,
  updateLeadNote,
  updateStaffProfile,
  type Lead,
  type LeadNote,
  type StaffUser,
  type StaffUserRow,
} from "@/lib/staff-api";
import { announceSessionChanged } from "@/lib/whoami-context";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Yard Relay" },
      // The panel holds visitor contact details, so it must never be indexed.
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

/** The session states the page moves through. `checking` avoids flashing the sign-in form at someone
 *  who is already signed in. */
type Phase = "checking" | "signed-out" | "mfa" | "ready";

function AdminPage() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [user, setUser] = useState<StaffUser | null>(null);

  // On load, ask the server who we are. The cookie decides; the page never guesses from local state.
  useEffect(() => {
    let live = true;
    staffMe()
      .then((r) => {
        if (!live) return;
        setUser(r.user);
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (!live) return;
        // A 403 means the password was accepted but an authenticator is still owed.
        if (err instanceof ApiClientError && err.code === "mfa_required") setPhase("mfa");
        else setPhase("signed-out");
      });
    return () => {
      live = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    await staffLogout().catch(() => {});
    setUser(null);
    setPhase("signed-out");
    announceSessionChanged();
  }, []);

  if (phase === "checking") {
    return (
      <Centered>
        <LoaderCircle className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 text-sm text-muted-foreground">Checking your session…</p>
      </Centered>
    );
  }

  if (phase === "signed-out" || phase === "mfa") {
    return (
      <SignIn
        phase={phase}
        onMfa={() => setPhase("mfa")}
        onReady={(u) => {
          setUser(u);
          setPhase("ready");
          announceSessionChanged();
        }}
      />
    );
  }

  return <Panel user={user} onSignOut={signOut} onUser={setUser} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <section className="section-space">
      <div className="site-container">
        <div className="mx-auto flex max-w-md flex-col items-center rounded-lg border bg-card p-8 card-shadow">
          {children}
        </div>
      </div>
    </section>
  );
}

function SignIn({
  phase,
  onMfa,
  onReady,
}: {
  phase: Phase;
  onMfa: () => void;
  onReady: (user: StaffUser) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [provisioning, setProvisioning] = useState(false);

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const outcome = await staffLogin(email.trim(), password);
      if (outcome.next === "mfa") onMfa();
      else onReady(outcome.user);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await staffMfa(code.trim());
      onReady(r.user);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "That code did not work.");
    } finally {
      setBusy(false);
    }
  };

  /**
   * Create the default administrator.
   *
   * Offered from the sign-in screen because that is exactly when it is needed: a fresh install has no
   * account to sign in with. The server refuses once one exists, so this button cannot be a way back in.
   */
  const provision = async () => {
    setError("");
    setNotice("");
    setProvisioning(true);
    try {
      const r = await bootstrapAdmin();
      if (r.created) {
        setEmail(r.email);
        setPassword(r.password);
        setNotice(
          `Administrator created. Sign in with ${r.email} / ${r.password} — then change it in the Account tab.`,
        );
      } else {
        setNotice("An administrator already exists. Sign in with the credentials you were given.");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create the administrator.");
    } finally {
      setProvisioning(false);
    }
  };

  return (
    <section className="section-space">
      <div className="site-container">
        <div className="mx-auto max-w-md rounded-lg border bg-card p-6 card-shadow sm:p-8">
          <h1 className="text-2xl font-extrabold">
            {phase === "mfa" ? "Two-factor code" : "Admin sign in"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {phase === "mfa"
              ? "Enter the 6-digit code from your authenticator app."
              : "Staff access only. This area shows visitor contact details."}
          </p>

          {phase === "mfa" ? (
            <form onSubmit={submitCode} noValidate className="mt-6 grid gap-5">
              <div className={fieldClass}>
                <label htmlFor="mfa-code" className={labelClass}>
                  Authentication code
                </label>
                <Input
                  id="mfa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setError("");
                  }}
                  aria-invalid={!!error}
                />
              </div>
              {error && (
                <p role="alert" className="text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? "Checking…" : "Verify"}
              </Button>
            </form>
          ) : (
            <form onSubmit={submitPassword} noValidate className="mt-6 grid gap-5">
              <div className={fieldClass}>
                <label htmlFor="admin-email" className={labelClass}>
                  Email or username
                </label>
                <Input
                  id="admin-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  aria-invalid={!!error}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="admin-password" className={labelClass}>
                  Password
                </label>
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  aria-invalid={!!error}
                />
              </div>
              {error && (
                <p role="alert" className="text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="rounded-md border bg-brand-soft p-3 text-sm">
                  {notice}
                </p>
              )}
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
              </Button>
              <Button type="button" variant="outline" onClick={provision} disabled={provisioning}>
                {provisioning ? <LoaderCircle className="animate-spin" /> : <ShieldAlert />}
                Create the first administrator
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

/** Statuses a request can move through, matching the column's CHECK constraint. */
/**
 * The statuses the dropdown offers, in the order the work flows.
 *
 * Six, not ten. The stored vocabulary is larger, but these are the six that mean something distinct
 * to the owner (see OFFERED_STATUSES in the server). The values stay the stored ones -- "Pending" is
 * stored as `reviewing` -- so no row is rewritten to show a friendlier label.
 */
const STATUSES = [
  ["new", "New"],
  ["reviewing", "Pending"],
  ["quoted", "Quoted"],
  ["won", "Completed"],
  ["withdrawn", "Cancelled"],
  ["spam", "Spam"],
] as const;

function Panel({
  user,
  onSignOut,
  onUser,
}: {
  user: StaffUser | null;
  onSignOut: () => void;
  onUser: (u: StaffUser) => void;
}) {
  const [tab, setTab] = useState<"quotes" | "trash" | "users" | "account">("quotes");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [spam, setSpam] = useState<Lead[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      // Both lists are fetched together so moving a request between them never leaves one stale.
      const [active, deleted] = await Promise.all([listLeads("active"), listLeads("spam")]);
      setLeads(active.leads);
      setSpam(deleted.leads);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load quote requests.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="section-space">
      <div className="site-container">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold">Admin</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Signed in as <strong>{user?.displayName ?? "staff"}</strong>
              {user?.role ? ` (${user.role})` : ""}
            </p>
          </div>
          <Button variant="outline" onClick={onSignOut}>
            <LogOut /> Sign out
          </Button>
        </div>

        <div className="mt-7 flex flex-wrap gap-2 border-b">
          <TabButton
            active={tab === "quotes"}
            onClick={() => setTab("quotes")}
            icon={<Inbox className="h-4 w-4" />}
          >
            Quote requests
          </TabButton>
          <TabButton
            active={tab === "trash"}
            onClick={() => setTab("trash")}
            icon={<Trash2 className="h-4 w-4" />}
          >
            Trash{spam && spam.length > 0 ? ` (${spam.length})` : ""}
          </TabButton>
          <TabButton
            active={tab === "users"}
            onClick={() => setTab("users")}
            icon={<Users className="h-4 w-4" />}
          >
            Users
          </TabButton>
          <TabButton
            active={tab === "account"}
            onClick={() => setTab("account")}
            icon={<KeyRound className="h-4 w-4" />}
          >
            Account
          </TabButton>
        </div>

        <div className="mt-7">
          {tab === "quotes" && (
            <QuotesTab
              leads={leads}
              error={error}
              query={query}
              onQuery={setQuery}
              refreshing={refreshing}
              onRefresh={load}
              view="active"
              onChanged={() => void load()}
            />
          )}
          {tab === "trash" && (
            <QuotesTab
              leads={spam}
              error={error}
              query={query}
              onQuery={setQuery}
              refreshing={refreshing}
              onRefresh={load}
              view="spam"
              onChanged={() => void load()}
            />
          )}
          {tab === "users" && <UsersTab />}
          {tab === "account" && <AccountTab user={user} onUser={onUser} />}
        </div>
      </div>
    </section>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`-mb-px flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2 text-sm font-bold transition-colors ${
        active
          ? "border-primary text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function QuotesTab({
  leads,
  error,
  query,
  onQuery,
  refreshing,
  onRefresh,
  view,
  onChanged,
}: {
  leads: Lead[] | null;
  error: string;
  query: string;
  onQuery: (value: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
  view: "active" | "spam";
  onChanged: () => void;
}) {
  const needle = query.trim().toLowerCase();
  const shown = (leads ?? []).filter((l) =>
    !needle
      ? true
      : [l.reference, l.city, l.zip, l.contactName, l.contactEmail, l.contactPhone, l.status]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle)),
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            className="pl-9"
            placeholder="Search reference, city, ZIP or contact…"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            aria-label="Search quote requests"
          />
        </div>
        <span className="text-sm text-muted-foreground">
          {leads === null ? "Loading…" : `${shown.length} of ${leads.length}`}
        </span>
        <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Refresh
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm font-semibold text-destructive">
          {error}
        </p>
      )}

      {leads !== null && shown.length === 0 && !error && (
        <div className="mt-6 rounded-lg border bg-card p-10 text-center">
          {view === "spam" ? (
            <Trash2 className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          ) : (
            <Inbox className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          )}
          <p className="mt-3 font-bold">
            {leads.length === 0
              ? view === "spam"
                ? "Trash is empty"
                : "No quote requests yet"
              : "Nothing matches that search"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {leads.length === 0
              ? view === "spam"
                ? "Deleted quote requests appear here, and can be restored."
                : "Requests from the public form will appear here."
              : "Try a different reference, city or ZIP."}
          </p>
        </div>
      )}

      <div className="mt-5 grid gap-3">
        {shown.map((lead) => (
          <LeadRow key={lead.id} lead={lead} view={view} onChanged={onChanged} />
        ))}
      </div>
    </>
  );
}

/**
 * Correct the visitor's contact details.
 *
 * Only name, email and phone. The ZIP, project, debris and size are what the visitor asked for and
 * what the request was matched against, so they are shown as fixed text rather than inputs: editing
 * them would make the stored match a lie.
 */
function EditContactForm({
  lead,
  saving,
  onCancel,
  onSave,
}: {
  lead: Lead;
  saving: boolean;
  onCancel: () => void;
  onSave: (contact: {
    contactName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
  }) => void;
}) {
  const [name, setName] = useState(lead.contactName ?? "");
  const [email, setEmail] = useState(lead.contactEmail ?? "");
  const [phone, setPhone] = useState(lead.contactPhone ?? "");
  const [problem, setProblem] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // The server insists on a way to reach the visitor; catching it here saves a round trip.
    if (email.trim() === "" && phone.trim() === "") {
      setProblem("Keep at least an email address or a phone number.");
      return;
    }
    if (email.trim() !== "" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setProblem("Enter a valid email address.");
      return;
    }
    setProblem("");
    onSave({
      contactName: name.trim() === "" ? null : name.trim(),
      contactEmail: email.trim() === "" ? null : email.trim(),
      contactPhone: phone.trim() === "" ? null : phone.trim(),
    });
  };

  return (
    <form onSubmit={submit} className="mt-4 rounded-md border bg-muted/30 p-4">
      <p className="text-sm font-bold">Edit contact details</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1">
          <span className="text-xs font-bold">Name</span>
          <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid gap-1">
          <span className="text-xs font-bold">Email</span>
          <Input
            type="email"
            value={email}
            maxLength={200}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="grid gap-1">
          <span className="text-xs font-bold">Phone</span>
          <Input
            type="tel"
            value={phone}
            maxLength={40}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
      </div>
      {problem && (
        <p role="alert" className="mt-3 text-sm font-semibold text-destructive">
          {problem}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? <LoaderCircle className="animate-spin" /> : <CheckCheck className="h-4 w-4" />}
          Save changes
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function LeadRow({
  lead,
  view,
  onChanged,
}: {
  lead: Lead;
  view: "active" | "spam";
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState<LeadNote[] | null>(null);
  const [draft, setDraft] = useState("");

  const place = [lead.city, lead.stateCode].filter(Boolean).join(", ") || lead.zip;

  /** Every mutation reloads the lists, so a request that moves between tabs cannot be shown twice. */
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setSaving(true);
    setError("");
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : fallback);
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = (status: string) =>
    run(() => setLeadStatus(lead.id, status), "Could not update this request.");
  const moveToTrash = () =>
    run(() => setLeadDeleted(lead.id, true), "Could not move this to trash.");
  const restore = () =>
    run(() => setLeadDeleted(lead.id, false), "Could not restore this request.");

  const saveNote = () =>
    run(async () => {
      const r = await addLeadNote(lead.id, draft);
      setNotes(r.notes);
      setDraft("");
    }, "Could not save the note.");

  // Notes are loaded lazily, when the row is first opened, so a long list stays cheap.
  useEffect(() => {
    if (!open || notes !== null) return;
    let alive = true;
    void listLeadNotes(lead.id)
      .then((r) => {
        if (alive) setNotes(r.notes);
      })
      .catch(() => {
        if (alive) setNotes([]);
      });
    return () => {
      alive = false;
    };
  }, [open, notes, lead.id]);

  return (
    <article className="rounded-lg border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-4 p-4 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/quotes/$reference"
              params={{ reference: lead.reference }}
              className="font-mono text-sm font-bold text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {lead.reference}
            </Link>
            <StatusPill status={lead.status} />
          </div>
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {lead.contactName ?? "No name given"} · {place} · {lead.projectCode} / {lead.debrisCode}
            {lead.sizeCode ? ` / ${lead.sizeCode} yd` : ""}
          </p>
        </div>
        <time
          className="hidden shrink-0 text-xs text-muted-foreground sm:block"
          dateTime={lead.createdAt}
        >
          {formatWhen(lead.createdAt)}
        </time>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="border-t p-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail icon={<MapPin className="h-4 w-4" />} label="Location">
              {place} {lead.zip}
              {lead.stateName ? ` · ${lead.stateName}` : ""}
            </Detail>
            <Detail icon={<CalendarDays className="h-4 w-4" />} label="Timing">
              {lead.timing}
              {lead.requestedDate ? ` · ${lead.requestedDate}` : ""}
              {lead.rentalDays ? ` · ${lead.rentalDays} days` : ""}
            </Detail>
            <Detail icon={<Building2 className="h-4 w-4" />} label="Requested provider">
              {lead.companySlug ? (
                <Link
                  to="/companies/$slug"
                  params={{ slug: lead.companySlug }}
                  className="font-bold text-primary hover:underline"
                >
                  {lead.companyName ?? lead.companySlug}
                </Link>
              ) : (
                "Any listed provider"
              )}
            </Detail>
            <Detail icon={<BadgeCheck className="h-4 w-4" />} label="Preferred contact">
              {lead.preferredContact ?? "Not stated"}
            </Detail>
            <Detail icon={<Mail className="h-4 w-4" />} label="Email">
              {lead.contactEmail ? (
                <a className="text-primary hover:underline" href={`mailto:${lead.contactEmail}`}>
                  {lead.contactEmail}
                </a>
              ) : (
                "Not given"
              )}
            </Detail>
            <Detail icon={<Phone className="h-4 w-4" />} label="Phone">
              {lead.contactPhone ? (
                <a className="text-primary hover:underline" href={`tel:${lead.contactPhone}`}>
                  {lead.contactPhone}
                </a>
              ) : (
                "Not given"
              )}
            </Detail>
          </dl>

          {lead.notes && (
            <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
              <p className="font-bold">Notes</p>
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{lead.notes}</p>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label htmlFor={`status-${lead.id}`} className="text-sm font-bold">
              Status
            </label>
            <select
              id={`status-${lead.id}`}
              className="h-10 cursor-pointer rounded-md border bg-background px-3 text-sm"
              value={lead.status}
              disabled={saving || view === "spam"}
              onChange={(e) => void changeStatus(e.target.value)}
            >
              {/* A request may carry a stored status that is no longer offered (qualified, closed,
                  handed_off...). It is shown as the current value so opening the row cannot silently
                  change it just by rendering. */}
              {!STATUSES.some(([value]) => value === lead.status) && (
                <option value={lead.status}>{lead.status.replace(/_/g, " ")}</option>
              )}
              {STATUSES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing((v) => !v)}
              disabled={saving}
            >
              <Pencil className="h-4 w-4" /> {editing ? "Close" : "Edit"}
            </Button>

            {view === "spam" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void restore()}
                disabled={saving}
              >
                <Undo2 className="h-4 w-4" /> Restore
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void moveToTrash()}
                disabled={saving}
              >
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            )}

            {saving && (
              <LoaderCircle
                className="h-4 w-4 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            )}
            {error && (
              <span role="alert" className="text-sm font-semibold text-destructive">
                {error}
              </span>
            )}
          </div>

          {editing && (
            <EditContactForm
              lead={lead}
              saving={saving}
              onCancel={() => setEditing(false)}
              onSave={(contact) =>
                run(async () => {
                  await updateLeadContact(lead.id, contact);
                  setEditing(false);
                }, "Could not save those changes.")
              }
            />
          )}

          <div className="mt-5 border-t pt-4">
            <p className="text-sm font-bold">Review comments</p>
            {notes === null ? (
              <p className="mt-2 text-sm text-muted-foreground">Loading…</p>
            ) : notes.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No comments yet.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {notes.map((n) => (
                  <NoteItem
                    key={n.id}
                    note={n}
                    disabled={saving}
                    onSave={async (body) => {
                      const r = await updateLeadNote(lead.id, n.id, body);
                      setNotes(r.notes);
                    }}
                    onDelete={async () => {
                      const r = await deleteLeadNote(lead.id, n.id);
                      setNotes(r.notes);
                    }}
                  />
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap items-start gap-2">
              <textarea
                className="min-h-20 min-w-56 flex-1 rounded-md border bg-background p-3 text-sm"
                placeholder="Leave a note about this request…"
                value={draft}
                maxLength={2000}
                aria-label="New review comment"
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button
                type="button"
                size="sm"
                onClick={() => void saveNote()}
                disabled={saving || draft.trim().length === 0}
              >
                <Plus className="h-4 w-4" /> Add comment
              </Button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

function NoteItem({
  note,
  disabled,
  onSave,
  onDelete,
}: {
  note: LeadNote;
  disabled: boolean;
  onSave: (body: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave(text);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save the comment.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not delete the comment.");
      setBusy(false);
    }
  };

  return (
    <li className="rounded-md border bg-muted/40 p-3 text-sm">
      {editing ? (
        <textarea
          className="min-h-20 w-full rounded-md border bg-background p-2"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          aria-label="Edit comment"
        />
      ) : (
        <p className="whitespace-pre-wrap">{note.body}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <time className="text-xs text-muted-foreground" dateTime={note.createdAt}>
          {formatWhen(note.createdAt)}
        </time>
        {editing ? (
          <>
            <Button type="button" size="sm" onClick={() => void save()} disabled={busy || disabled || !text.trim()}>
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setText(note.body);
                setEditing(false);
              }}
              disabled={busy}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} disabled={busy || disabled}>
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void remove()} disabled={busy || disabled}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </>
        )}
        {error && (
          <span role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </span>
        )}
      </div>
    </li>
  );
}

function StatusPill({ status }: { status: string }) {
  // Colour carries meaning here (open / in progress / finished / discarded), so the words stay plain.
  const tone =
    status === "won" || status === "quoted" || status === "handed_off"
      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
      : status === "spam" || status === "withdrawn"
        ? "border-border bg-muted text-muted-foreground"
        : "border-amber-300 bg-amber-50 text-amber-900";
  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${tone}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function Detail({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-muted-foreground" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</dt>
        <dd className="text-sm">{children}</dd>
      </div>
    </div>
  );
}

/** A short, local-feeling timestamp: today shows a time, older shows a date. */
function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function UsersTab() {
  const [rows, setRows] = useState<StaffUserRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ email: "", displayName: "", role: "operations" });

  const load = useCallback(async () => {
    try {
      const r = await listStaffUsers();
      setRows(r.users);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load staff accounts.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await createStaffUser(form);
      setNotice(`Created ${form.email}. They will activate their account from the invite.`);
      setForm({ email: "", displayName: "", role: "operations" });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create that account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-7 lg:grid-cols-[1fr_22rem]">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <Users className="h-5 w-5" /> Staff accounts
        </h2>
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
        <div className="mt-4 overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-2 font-bold">Name</th>
                <th className="px-4 py-2 font-bold">Email</th>
                <th className="px-4 py-2 font-bold">Role</th>
                <th className="px-4 py-2 font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((u) => (
                <tr key={u.id} className="border-t">
                  <td className="px-4 py-2">{u.displayName}</td>
                  <td className="px-4 py-2 text-muted-foreground">{u.email}</td>
                  <td className="px-4 py-2">{u.role}</td>
                  <td className="px-4 py-2">{u.status}</td>
                </tr>
              ))}
              {rows !== null && rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                    No staff accounts yet.
                  </td>
                </tr>
              )}
              {rows === null && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={add} noValidate className="rounded-lg border bg-card p-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <UserPlus className="h-5 w-5" /> Add a user
        </h2>
        <div className="mt-4 grid gap-4">
          <div className={fieldClass}>
            <label htmlFor="new-name" className={labelClass}>
              Full name
            </label>
            <Input
              id="new-name"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              required
            />
          </div>
          <div className={fieldClass}>
            <label htmlFor="new-email" className={labelClass}>
              Email
            </label>
            <Input
              id="new-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <div className={fieldClass}>
            <label htmlFor="new-role" className={labelClass}>
              Role
            </label>
            <select
              id="new-role"
              className="h-11 cursor-pointer rounded-md border bg-background px-3"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="operations">Operations</option>
              <option value="editor">Editor</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {notice && (
            <p role="status" className="rounded-md border bg-brand-soft p-3 text-sm">
              {notice}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Plus />} Create account
          </Button>
        </div>
      </form>
    </div>
  );
}

function AccountTab({
  user,
  onUser,
}: {
  user: StaffUser | null;
  onUser: (u: StaffUser) => void;
}) {
  const [username, setUsername] = useState(user?.username ?? "");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [profileState, setProfileState] = useState<{ kind: "idle" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "",
  });
  const [profileBusy, setProfileBusy] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "",
  });
  const [busy, setBusy] = useState(false);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileBusy(true);
    setProfileState({ kind: "idle", text: "" });
    try {
      const r = await updateStaffProfile({
        username: username.trim() || null,
        displayName: displayName.trim(),
        email: email.trim(),
      });
      onUser(r.user);
      setProfileState({ kind: "ok", text: "Profile saved." });
      announceSessionChanged();
    } catch (err) {
      setProfileState({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Could not save your profile.",
      });
    } finally {
      setProfileBusy(false);
    }
  };

  /**
   * Change the password.
   *
   * Every session for the account is revoked server-side, so this page's own session is replaced in
   * the same response; the browser keeps working because the client captures the new cookie and CSRF
   * token automatically.
   */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) {
      setState({ kind: "error", text: "The two new passwords do not match." });
      return;
    }
    // Mirrors the server's own policy so the answer arrives before the round trip, not instead of it.
    if (next.length < 15) {
      setState({ kind: "error", text: "Use at least 15 characters." });
      return;
    }
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setState({
        kind: "ok",
        text: "Password changed. Any other signed-in session has been signed out.",
      });
    } catch (err) {
      setState({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Could not change your password.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid max-w-lg gap-12">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <Users className="h-5 w-5" /> Profile
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Change the name shown in the header, your username, and your email.
        </p>
        <form onSubmit={saveProfile} noValidate className="mt-5 grid gap-5">
          <div className={fieldClass}>
            <label htmlFor="staff-username" className={labelClass}>
              Username
            </label>
            <Input
              id="staff-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />
          </div>
          <div className={fieldClass}>
            <label htmlFor="staff-name" className={labelClass}>
              Name
            </label>
            <Input
              id="staff-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="name"
            />
          </div>
          <div className={fieldClass}>
            <label htmlFor="staff-email" className={labelClass}>
              Email
            </label>
            <Input
              id="staff-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>
          {profileState.kind !== "idle" && (
            <p
              role={profileState.kind === "error" ? "alert" : "status"}
              className={`rounded-md border p-3 text-sm ${profileState.kind === "error" ? "border-destructive bg-destructive/10 font-semibold text-destructive" : "bg-brand-soft"}`}
            >
              {profileState.text}
            </p>
          )}
          <Button type="submit" disabled={profileBusy}>
            {profileBusy ? <LoaderCircle className="animate-spin" /> : <CheckCheck />} Save profile
          </Button>
        </form>
      </div>
      <div>
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <KeyRound className="h-5 w-5" /> Change password
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Signed in as <strong>{user?.displayName}</strong>. Changing a password is optional; the
        account works either way.
      </p>
      <form onSubmit={submit} noValidate className="mt-5 grid gap-5">
        <div className={fieldClass}>
          <label htmlFor="cur-pw" className={labelClass}>
            Current password
          </label>
          <Input
            id="cur-pw"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </div>
        <div className={fieldClass}>
          <label htmlFor="new-pw" className={labelClass}>
            New password
          </label>
          <Input
            id="new-pw"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
          />
        </div>
        <div className={fieldClass}>
          <label htmlFor="cf-pw" className={labelClass}>
            Confirm new password
          </label>
          <Input
            id="cf-pw"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>
        {state.kind !== "idle" && (
          <p
            role={state.kind === "error" ? "alert" : "status"}
            className={`rounded-md border p-3 text-sm ${state.kind === "error" ? "border-destructive bg-destructive/10 font-semibold text-destructive" : "bg-brand-soft"}`}
          >
            {state.text}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" /> : <CheckCheck />} Update password
        </Button>
      </form>
      </div>
    </div>
  );
}
