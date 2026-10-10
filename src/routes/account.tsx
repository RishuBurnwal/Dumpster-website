import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageIntro } from "@/components/site/primitives";
import { fieldClass, labelClass } from "@/components/site/primitives";
import { ApiClientError, type AddressInput, type PublicAddress } from "@/lib/customer-api";
import { useCustomer } from "@/lib/customer-context";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Your account — Yard Relay" },
      { name: "description", content: "Manage your saved dumpster request addresses." },
    ],
  }),
  component: AccountPage,
});

const EMPTY: AddressInput = {
  label: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  isDefault: false,
};

function AccountPage() {
  const navigate = useNavigate();
  const { customer, addresses, addressesLoading, logout, saveAddress, removeAddress, updateProfile } =
    useCustomer();
  const [editing, setEditing] = useState<PublicAddress | null>(null);
  const [form, setForm] = useState<AddressInput>(EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // A signed-out visitor has nothing to do here; send them to sign in.
  useEffect(() => {
    if (customer === null) void navigate({ to: "/login" });
  }, [customer, navigate]);

  const startEdit = (a: PublicAddress) => {
    setEditing(a);
    setError("");
    setForm({
      label: a.label ?? "",
      line1: a.line1,
      line2: a.line2 ?? "",
      city: a.city,
      state: a.state,
      postalCode: a.postalCode,
      isDefault: a.isDefault,
    });
  };

  const reset = () => {
    setEditing(null);
    setForm(EMPTY);
    setError("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await saveAddress(
        {
          label: form.label || null,
          line1: form.line1,
          line2: form.line2 || null,
          city: form.city,
          state: form.state.toUpperCase(),
          postalCode: form.postalCode,
          isDefault: form.isDefault === true,
        },
        editing?.id,
      );
      reset();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save the address.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    setError("");
    try {
      await removeAddress(id);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not remove the address.");
    }
  };

  if (customer === undefined) {
    return (
      <section className="section-space">
        <div className="site-container">
          <p className="text-muted-foreground">Loading your account…</p>
        </div>
      </section>
    );
  }

  if (customer === null) return null;

  return (
    <>
      <PageIntro eyebrow="Your account" title={customer.displayName || customer.username || customer.email}>
        <p>
          Signed in as {customer.username ? `${customer.username} · ` : ""}
          {customer.email}.{" "}
          <button
            type="button"
            className="font-bold text-primary hover:underline"
            onClick={() => void logout()}
          >
            Sign out
          </button>
        </p>
      </PageIntro>
      <section className="section-space">
        <div className="site-container space-y-12">
          <ProfileSettings customer={customer} updateProfile={updateProfile} />
          <div className="grid gap-12 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <h2 className="text-2xl font-extrabold">Saved addresses</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              These are reused when you request a quote.
            </p>
            {addressesLoading && <p className="mt-6 text-sm text-muted-foreground">Loading…</p>}
            {!addressesLoading && addresses.length === 0 && (
              <p className="mt-6 rounded-md border bg-secondary p-4 text-sm">
                No saved addresses yet. Add one to speed up future requests.
              </p>
            )}
            <ul className="mt-6 space-y-4">
              {addresses.map((a) => (
                <li key={a.id} className="rounded-lg border bg-card p-5 card-shadow">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-extrabold">
                        {a.label || "Address"}
                        {a.isDefault && (
                          <span className="ml-2 rounded-sm bg-brand-soft px-2 py-0.5 text-xs font-bold text-primary">
                            Default
                          </span>
                        )}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {a.line1}
                        {a.line2 ? `, ${a.line2}` : ""}
                        <br />
                        {a.city}, {a.state} {a.postalCode}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => startEdit(a)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void remove(a.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-8 text-sm text-muted-foreground">
              Need a quote instead?{" "}
              <Link
                to="/quote"
                search={{ company: "" }}
                className="font-bold text-primary hover:underline"
              >
                Request a quote
              </Link>
            </p>
          </div>

          <div className="rounded-lg border bg-card p-6 card-shadow sm:p-8">
            <h2 className="text-xl font-extrabold">
              {editing ? "Edit address" : "Add an address"}
            </h2>
            <form onSubmit={submit} noValidate className="mt-6 grid gap-5">
              <div className={fieldClass}>
                <label htmlFor="addr-label" className={labelClass}>
                  Label <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="addr-label"
                  value={form.label ?? ""}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="Home"
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="addr-line1" className={labelClass}>
                  Address line 1
                </label>
                <Input
                  id="addr-line1"
                  autoComplete="address-line1"
                  value={form.line1}
                  onChange={(e) => setForm({ ...form, line1: e.target.value })}
                  aria-invalid={!!error}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="addr-line2" className={labelClass}>
                  Address line 2{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="addr-line2"
                  autoComplete="address-line2"
                  value={form.line2 ?? ""}
                  onChange={(e) => setForm({ ...form, line2: e.target.value })}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="addr-city" className={labelClass}>
                  City
                </label>
                <Input
                  id="addr-city"
                  autoComplete="address-level2"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  aria-invalid={!!error}
                />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className={fieldClass}>
                  <label htmlFor="addr-state" className={labelClass}>
                    State
                  </label>
                  <Input
                    id="addr-state"
                    autoComplete="address-level1"
                    maxLength={2}
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
                    placeholder="TX"
                    aria-invalid={!!error}
                  />
                </div>
                <div className={fieldClass}>
                  <label htmlFor="addr-zip" className={labelClass}>
                    ZIP code
                  </label>
                  <Input
                    id="addr-zip"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={10}
                    value={form.postalCode}
                    onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                    placeholder="78701"
                    aria-invalid={!!error}
                  />
                </div>
              </div>
              <label className="flex items-center gap-3 text-sm font-bold">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={form.isDefault === true}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                />
                Use as my default address
              </label>
              {error && (
                <p role="alert" className="text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-3">
                <Button type="submit" disabled={busy}>
                  {busy ? "Saving…" : editing ? "Save changes" : "Add address"}
                </Button>
                {editing && (
                  <Button type="button" variant="outline" onClick={reset}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </div>
          </div>
        </div>
      </section>
    </>
  );
}

function ProfileSettings({
  customer,
  updateProfile,
}: {
  customer: { username: string | null; displayName: string | null; email: string; phone: string | null };
  updateProfile: (input: {
    username?: string | null;
    displayName?: string | null;
    email?: string;
    phone?: string | null;
  }) => Promise<void>;
}) {
  const [username, setUsername] = useState(customer.username ?? "");
  const [displayName, setDisplayName] = useState(customer.displayName ?? "");
  const [email, setEmail] = useState(customer.email);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setOk("");
    setBusy(true);
    try {
      await updateProfile({
        username: username.trim() || null,
        displayName: displayName.trim() || null,
        email: email.trim(),
        phone: phone.trim() || null,
      });
      setOk("Settings saved.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save your settings.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl rounded-lg border bg-card p-6 card-shadow">
      <h2 className="text-2xl font-extrabold">Settings</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Update the name shown after you sign in, plus username, email, and phone.
      </p>
      <form onSubmit={submit} noValidate className="mt-6 grid gap-5">
        <div className={fieldClass}>
          <label htmlFor="set-username" className={labelClass}>
            Username
          </label>
          <Input
            id="set-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
        </div>
        <div className={fieldClass}>
          <label htmlFor="set-name" className={labelClass}>
            Name
          </label>
          <Input
            id="set-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            autoComplete="name"
          />
        </div>
        <div className={fieldClass}>
          <label htmlFor="set-email" className={labelClass}>
            Email
          </label>
          <Input
            id="set-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>
        <div className={fieldClass}>
          <label htmlFor="set-phone" className={labelClass}>
            Phone
          </label>
          <Input
            id="set-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
        {ok && (
          <p role="status" className="text-sm font-semibold text-primary">
            {ok}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </Button>
      </form>
    </div>
  );
}
