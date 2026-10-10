import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageIntro } from "@/components/site/primitives";
import { fieldClass, labelClass } from "@/components/site/primitives";
import { ApiClientError } from "@/lib/customer-api";
import { useCustomer } from "@/lib/customer-context";
import { staffLogin } from "@/lib/staff-api";
import { announceSessionChanged } from "@/lib/whoami-context";
import { readFormFields, useAutofillSync } from "@/lib/autofill";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — Yard Relay" },
      {
        name: "description",
        content: "Sign in to your optional Yard Relay account to manage saved addresses.",
      },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const { login } = useCustomer();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  /**
   * The email and password actually in the boxes.
   *
   * A sign-in form is the single most likely thing on the site to be filled by a password manager,
   * and a manager that writes without firing a change event left this component holding two empty
   * strings while the visitor looked at their filled-in credentials -- so the form refused with
   * "Enter your email address and password" and then blanked both fields (BUG-076).
   */
  const reconcile = useCallback(() => {
    const fields = readFormFields(formRef.current);
    const nextEmail = fields["login-email"] ?? "";
    const nextPassword = fields["login-password"] ?? "";
    setEmail(nextEmail);
    setPassword(nextPassword);
    return { email: nextEmail, password: nextPassword };
  }, []);

  const applyAutofill = useCallback(() => {
    const current = reconcile();
    if (current.email.trim() && current.password) setError("");
  }, [reconcile]);
  useAutofillSync(formRef, applyAutofill);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const current = reconcile();
    if (!current.email.trim() || !current.password) {
      setError("Enter your email or username, and password.");
      return;
    }
    setBusy(true);
    try {
      try {
        await login(current.email.trim(), current.password);
        await navigate({ to: "/account" });
        return;
      } catch (err) {
        const notCustomer =
          err instanceof ApiClientError && (err.status === 401 || err.code === "invalid_credentials");
        if (!notCustomer) throw err;
      }
      const outcome = await staffLogin(current.email.trim(), current.password);
      announceSessionChanged();
      await navigate({ to: "/admin" });
      if (outcome.next === "mfa") return;
    } catch (err) {
      // The server deliberately returns one generic message so accounts cannot be enumerated.
      setError(
        err instanceof ApiClientError ? err.message : "Could not sign you in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageIntro eyebrow="Optional account" title="Sign in">
        <p>An account is optional — you can still request a quote without one.</p>
      </PageIntro>
      <section className="section-space">
        <div className="site-container">
          <div className="mx-auto max-w-md rounded-lg border bg-card p-6 card-shadow sm:p-8">
            <form ref={formRef} onSubmit={submit} noValidate className="grid gap-6">
              <div className={fieldClass}>
                <label htmlFor="login-email" className={labelClass}>
                  Email or username
                </label>
                <Input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? "login-error" : undefined}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="login-password" className={labelClass}>
                  Password
                </label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? "login-error" : undefined}
                />
              </div>
              {error && (
                <p id="login-error" role="alert" className="text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
              </Button>
            </form>
            <p className="mt-6 text-center text-sm text-muted-foreground">
              No account yet?{" "}
              <Link to="/register" className="font-bold text-primary hover:underline">
                Create one
              </Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
