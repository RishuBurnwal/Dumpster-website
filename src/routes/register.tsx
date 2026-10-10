import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageIntro } from "@/components/site/primitives";
import { fieldClass, labelClass, selectClass } from "@/components/site/primitives";
import { ApiClientError } from "@/lib/customer-api";
import { useCustomer } from "@/lib/customer-context";
import { YARD_OPTIONS } from "@/lib/site-data";
import { readFormFields, useAutofillSync } from "@/lib/autofill";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Create an account — Yard Relay" },
      {
        name: "description",
        content:
          "Create an optional Yard Relay account to save addresses for faster quote requests.",
      },
    ],
  }),
  component: RegisterPage,
});

// Mirrors src/server/crypto.ts checkPasswordPolicy so the user is told the rule before a round trip.
// The server remains authoritative and re-checks; this is only to avoid a pointless request.
const MIN_PASSWORD = 15;

function RegisterPage() {
  const navigate = useNavigate();
  const { register } = useCustomer();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [preferredYard, setPreferredYard] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  /**
   * What the boxes actually hold.
   *
   * Browsers offer to fill a registration form from a saved profile, and a fill that arrives
   * without a change event left this component with empty strings over visibly-filled fields: the
   * form answered "Enter your email address" and then wiped the email box (BUG-076).
   */
  const reconcile = useCallback(() => {
    const f = readFormFields(formRef.current);
    const current = {
      displayName: f["reg-name"] ?? "",
      email: f["reg-email"] ?? "",
      phone: f["reg-phone"] ?? "",
      website: f["reg-website"] ?? "",
      password: f["reg-password"] ?? "",
      confirm: f["reg-confirm"] ?? "",
      preferredYard: f["reg-yard"] ?? "",
    };
    setDisplayName(current.displayName);
    setEmail(current.email);
    setPhone(current.phone);
    setWebsite(current.website);
    setPassword(current.password);
    setConfirm(current.confirm);
    setPreferredYard(current.preferredYard);
    return current;
  }, []);

  const applyAutofill = useCallback(() => {
    if (reconcile().email.trim()) setError("");
  }, [reconcile]);
  useAutofillSync(formRef, applyAutofill);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const current = reconcile();
    if (!current.email.trim()) {
      setError("Enter your email address.");
      return;
    }
    if (current.password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (current.password !== current.confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await register({
        email: current.email.trim(),
        password: current.password,
        ...(current.displayName.trim() ? { displayName: current.displayName.trim() } : {}),
        ...(current.preferredYard ? { preferredYard: current.preferredYard } : {}),
        ...(current.phone.trim() ? { phone: current.phone.trim() } : {}),
        ...(current.website.trim() ? { website: current.website.trim() } : {}),
      });
      await navigate({ to: "/account" });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not create your account. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageIntro eyebrow="Optional account" title="Create an account">
        <p>
          Save your addresses once, then reuse them on future quote requests. You can still request
          a quote as a guest.
        </p>
      </PageIntro>
      <section className="section-space">
        <div className="site-container">
          <div className="mx-auto max-w-md rounded-lg border bg-card p-6 card-shadow sm:p-8">
            <form ref={formRef} onSubmit={submit} noValidate className="grid gap-6">
              <div className={fieldClass}>
                <label htmlFor="reg-name" className={labelClass}>
                  Name <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="reg-name"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="reg-yard" className={labelClass}>
                  Preferred dumpster size{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <select
                  id="reg-yard"
                  className={selectClass}
                  value={preferredYard}
                  onChange={(e) => setPreferredYard(e.target.value)}
                >
                  <option value="">Not sure yet</option>
                  {YARD_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <p className="text-sm text-muted-foreground">
                  We will use this to pre-fill your searches. You can change it any time.
                </p>
              </div>
              <div className={fieldClass}>
                <label htmlFor="reg-email" className={labelClass}>
                  Email
                </label>
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? "reg-error" : undefined}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="reg-phone" className={labelClass}>
                  Phone <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="reg-website" className={labelClass}>
                  Website <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="reg-website"
                  type="text"
                  autoComplete="url"
                  inputMode="url"
                  placeholder="https://"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="reg-password" className={labelClass}>
                  Password
                </label>
                <Input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? "reg-error" : "reg-password-hint"}
                />
                <p id="reg-password-hint" className="text-sm text-muted-foreground">
                  At least {MIN_PASSWORD} characters.
                </p>
              </div>
              <div className={fieldClass}>
                <label htmlFor="reg-confirm" className={labelClass}>
                  Confirm password
                </label>
                <Input
                  id="reg-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? "reg-error" : undefined}
                />
              </div>
              {error && (
                <p id="reg-error" role="alert" className="text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? "Creating account…" : "Create account"}
              </Button>
            </form>
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link to="/login" className="font-bold text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
