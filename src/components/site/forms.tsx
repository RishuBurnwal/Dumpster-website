import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fieldClass, labelClass, selectClass } from "./primitives";
import { createQuoteRequest } from "@/lib/quotes";
import { readFormFields, useAutofillSync } from "@/lib/autofill";

type Errors = {
  zip?: string;
  project?: string;
  debris?: string;
  date?: string;
  name?: string;
  contact?: string;
  email?: string;
  consent?: string;
};

/**
 * The error line under a field.
 *
 * It keeps its height reserved so a message cannot shift the fields below it -- that shifting was
 * the cause of the form appearing to change alignment the moment Continue was pressed.
 *
 * The height is reserved with `min-h-5` only while a message exists. A permanently-present empty
 * paragraph carrying `role="alert"` is announced by screen readers on every render, so an untouched
 * form reported errors that were not there. `role="alert"` is now attached only when there is
 * something to say, and the reserved space comes from an empty span that is inert.
 */
function ErrorText({ id, children }: { id: string; children?: string | undefined }) {
  if (!children) return <span aria-hidden="true" className="block min-h-5" />;
  return (
    <p id={id} role="alert" className="min-h-5 text-sm font-semibold text-destructive">
      {children}
    </p>
  );
}

export function QuoteForm({
  initialCompany,
  initialCompanySlug,
  initialSize,
  initialZip,
  initialProject,
}: {
  initialCompany?: string | undefined;
  /** Listing slug for the API. Display name is `initialCompany` and must not be sent as the slug. */
  initialCompanySlug?: string | undefined;
  /** A yardage chosen on a company card, so the choice survives the trip into the form. */
  initialSize?: string | undefined;
  initialZip?: string | undefined;
  initialProject?: string | undefined;
}) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  /** True once the visitor has tried to move on, so errors never appear over an untouched form. */
  const [attempted, setAttempted] = useState(false);
  const [failed, setFailed] = useState("");
  const dateRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const stepRef = useRef(step);
  stepRef.current = step;
  const suppressSubmitUntil = useRef(0);

  const [data, setData] = useState({
    zip: initialZip && /^\d{5}$/.test(initialZip) ? initialZip : "",
    project: initialProject || "",
    debris: "",
    size: initialSize && initialSize !== "not-sure" ? initialSize : "not-sure",
    timing: "flexible",
    date: "",
    days: "",
    name: "",
    email: "",
    phone: "",
    contact: "email",
    notes: "",
    consent: false,
  });

  // A mirror of `data` that `reconcile` can read without being re-created on every keystroke. It is
  // only ever read to build the merge, never rendered from.
  const dataRef = useRef(data);
  dataRef.current = data;

  /**
   * Change one field and drop that field's error.
   *
   * Clearing on edit matters because the message describes the value that WAS there: leaving it up
   * while the visitor fixes the field tells them they are still wrong when they are not.
   */
  const update = (key: string, value: string | boolean) => {
    setData((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key as keyof Errors];
      // Email and phone satisfy one requirement, so fixing either clears the shared message.
      if (key === "email" || key === "phone") delete next.contact;
      return next;
    });
  };

  /**
   * Every field's real value, taking the DOM's word over state's.
   *
   * Each control's `id` is already its state key on this form, so the merge needs no mapping. This
   * exists because a value delivered by autofill never reached `update`, which meant validation
   * judged an empty state while the visitor was looking at a filled-in form (BUG-076).
   */
  const reconcile = useCallback(() => {
    const fields = readFormFields(formRef.current);
    let merged = dataRef.current;
    let changed = false;
    for (const [id, value] of Object.entries(fields)) {
      if (!(id in merged)) continue;
      if (id === "consent") {
        const checked = value === "1";
        if (merged.consent === checked) continue;
        merged = { ...merged, consent: checked };
        changed = true;
        continue;
      }
      if (merged[id as keyof typeof merged] === value) continue;
      merged = { ...merged, [id]: value };
      changed = true;
    }
    if (changed) {
      dataRef.current = merged;
      setData(merged);
    }
    return merged;
  }, []);

  // Pick up a fill that happened before the visitor touched anything, so the form does not wait
  // until submit to notice. Clearing the errors for the fields that just arrived is the "autofill
  // pe data filling error ni jaa rha hai" half of the report.
  const applyAutofill = useCallback(() => {
    const merged = reconcile();
    setErrors((current) => {
      const next = { ...current };
      if (merged.name.trim()) delete next.name;
      if (merged.email.trim() || merged.phone.trim()) delete next.contact;
      if (merged.email.trim() && /^\S+@\S+\.\S+$/.test(merged.email.trim())) delete next.email;
      if (merged.zip.trim()) delete next.zip;
      if (merged.consent) delete next.consent;
      const same =
        Object.keys(next).length === Object.keys(current).length &&
        Object.keys(current).every((k) => k in next);
      return same ? current : next;
    });
  }, [reconcile]);
  useAutofillSync(formRef, applyAutofill);
  // Step 3's email/phone/consent inputs are not in the DOM on mount. Re-read when they appear.
  useEffect(() => {
    const id = window.setTimeout(applyAutofill, 0);
    return () => window.clearTimeout(id);
  }, [step, applyAutofill]);

  const validate = (d: typeof data): Errors => {
    const next: Errors = {};
    if (step === 1) {
      if (!/^\d{5}$/.test(d.zip)) next.zip = "Enter a valid 5-digit ZIP code.";
      if (!d.project) next.project = "Choose a project type.";
      if (!d.debris) next.debris = "Choose a debris type.";
    }
    if (step === 2 && d.timing === "date" && !d.date) next.date = "Choose a preferred date.";
    if (step === 3) {
      if (!d.name.trim()) next.name = "Enter your name.";
      if (!d.email.trim() && !d.phone.trim()) {
        next.contact = "Enter at least an email address or phone number.";
      }
      if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) {
        next.email = "Enter a valid email address.";
      }
      if (!d.consent) next.consent = "Please acknowledge provider contact to continue.";
    }
    return next;
  };

  const next = () => {
    const found = validate(reconcile());
    if (Object.keys(found).length > 0) {
      setAttempted(true);
      setErrors(found);
      return;
    }
    setErrors({});
    setAttempted(false);
    suppressSubmitUntil.current = Date.now() + 800;
    setStep((value) => Math.min(3, value + 1));
    // The page is deliberately NOT scrolled here. Advancing a step used to jump the form to the top,
    // which reads as the form moving on its own; the owner's rule is that it stays put until the
    // visitor moves it. Nothing else in this handler touches scroll position.
  };

  /**
   * Send the request for real, then move to the confirmation.
   *
   * The reference shown on the thank-you page is the one the SERVER returned, not a number invented
   * here: a fabricated reference would match no stored row, and the visitor would quote it to us.
   */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // Continue and Submit share one slot. React reusing that node (or a second click landing on
    // Submit) would validate empty contact fields the instant step 3 appears (BUG-101).
    if (stepRef.current !== 3 || Date.now() < suppressSubmitUntil.current) return;
    setAttempted(true);
    // Read the DOM before judging it. Anything autofill put on screen without firing a change event
    // is still a real answer the visitor can see, and validating state alone rejected it (BUG-076).
    const current = reconcile();
    const found = validate(current);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    setFailed("");
    try {
      const result = await createQuoteRequest({
        zip: current.zip,
        project: current.project,
        debris: current.debris,
        size: current.size,
        timing: current.timing,
        date: current.date,
        days: current.days,
        name: current.name,
        email: current.email,
        phone: current.phone,
        contact: current.contact,
        notes: current.notes,
        company: initialCompanySlug ?? "",
      });
      navigate({
        to: "/quote/thank-you",
        search: { ref: result.reference },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message.trim() : "";
      setFailed(
        message || "We could not send this just now. Check your connection and try again.",
      );
      setBusy(false);
    }
  };

  /** The earliest date a request may ask for: today. Back-dating a rental request is meaningless. */
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form ref={formRef} onSubmit={submit} noValidate>
      <div className="mb-9 grid grid-cols-3 gap-2" aria-label={`Step ${step} of 3`}>
        {["Project", "Details", "Contact"].map((label, index) => (
          <div key={label}>
            <div className={`h-1.5 rounded-sm ${index + 1 <= step ? "bg-primary" : "bg-border"}`} />
            <p
              className={`mt-2 text-xs font-bold ${
                index + 1 === step ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              {index + 1}. {label}
            </p>
          </div>
        ))}
      </div>

      {initialCompany && (
        <div className="requested-provider mb-7 rounded-md border border-border bg-secondary px-4 py-3 text-sm">
          <span className="font-bold">Requested provider:</span> {initialCompany}
        </div>
      )}

      {step === 1 && (
        <fieldset className="grid gap-6">
          <legend className="mb-6 text-2xl font-extrabold">Tell us about your project</legend>
          <Field label="ZIP code" id="zip" error={attempted ? errors.zip : undefined}>
            <Input
              id="zip"
              inputMode="numeric"
              maxLength={5}
              value={data.zip}
              onChange={(e) => update("zip", e.target.value.replace(/\D/g, ""))}
              aria-describedby={attempted && errors.zip ? "zip-error" : undefined}
              aria-invalid={attempted && !!errors.zip}
              placeholder="e.g. 78701"
            />
          </Field>
          <SelectField
            label="Project type"
            id="project"
            value={data.project}
            onChange={(e) => update("project", e.target.value)}
            error={attempted ? errors.project : undefined}
            options={[
              ["", "Select a project"],
              ["cleanout", "Home cleanout"],
              ["construction", "Construction / renovation"],
              ["yard", "Yard waste"],
              ["other", "Other"],
            ]}
          />
          <SelectField
            label="Debris type"
            id="debris"
            value={data.debris}
            onChange={(e) => update("debris", e.target.value)}
            error={attempted ? errors.debris : undefined}
            options={[
              ["", "Select debris"],
              ["household", "Household items"],
              ["construction", "Construction debris"],
              ["yard", "Yard waste"],
              ["mixed", "Mixed / not sure"],
            ]}
          />
        </fieldset>
      )}

      {step === 2 && (
        <fieldset className="grid gap-6">
          <legend className="mb-6 text-2xl font-extrabold">Size and timing</legend>
          <SelectField
            label="Dumpster size"
            id="size"
            value={data.size}
            onChange={(e) => update("size", e.target.value)}
            options={[
              ["not-sure", "Not sure"],
              ["10", "10 yard"],
              ["15", "15 yard"],
              ["20", "20 yard"],
              ["30", "30 yard"],
              ["40", "40 yard"],
            ]}
          />
          <SelectField
            label="Timing"
            id="timing"
            value={data.timing}
            onChange={(e) => update("timing", e.target.value)}
            options={[
              ["asap", "As soon as possible"],
              ["date", "Pick a date"],
              ["flexible", "Flexible"],
            ]}
          />
          {data.timing === "date" && (
            <Field label="Preferred date" id="date" error={attempted ? errors.date : undefined}>
              {/* A native date input draws its OWN calendar indicator and only opens the picker
                  from that small target. Two things follow, and both were defects: a second
                  calendar glyph next to ours, and a click anywhere else in the field doing
                  nothing. So the native indicator is stretched over the whole input and made
                  transparent. It stays the picker's trigger -- which is why a click anywhere now
                  opens the calendar through the browser's own mechanism, with no `showPicker()` and
                  no user-gesture caveat -- while the only calendar the user SEES is ours. */}
              <div className="relative cursor-pointer">
                <Input
                  ref={dateRef}
                  id="date"
                  type="date"
                  min={today}
                  value={data.date}
                  onChange={(e) => update("date", e.target.value)}
                  aria-invalid={attempted && !!errors.date}
                  className="cursor-pointer pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                />
                <CalendarDays
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            </Field>
          )}
          <Field label="Estimated rental days (optional)" id="days">
            <Input
              id="days"
              type="number"
              min="1"
              max="60"
              value={data.days}
              onChange={(e) => update("days", e.target.value)}
              placeholder="e.g. 7"
            />
          </Field>
        </fieldset>
      )}

      {step === 3 && (
        <fieldset className="grid gap-6">
          <legend className="mb-2 text-2xl font-extrabold">How can a provider reach you?</legend>
          <p className="-mt-4 text-sm text-muted-foreground">
            Add a name, plus an email or a phone number. Notes can stay blank.
          </p>
          <Field
            label="Name"
            id="name"
            requiredMark
            error={attempted ? errors.name : undefined}
          >
            <Input
              id="name"
              name="name"
              autoComplete="name"
              value={data.name}
              onChange={(e) => update("name", e.target.value)}
              onInput={(e) => update("name", e.currentTarget.value)}
              aria-invalid={attempted && !!errors.name}
            />
          </Field>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field
              label="Email"
              id="email"
              optionalMark
              error={attempted ? errors.email : undefined}
            >
              <Input
                id="email"
                name="email"
                type="text"
                inputMode="email"
                autoComplete="email"
                value={data.email}
                onChange={(e) => update("email", e.target.value)}
                onInput={(e) => update("email", e.currentTarget.value)}
                aria-invalid={attempted && (!!errors.email || !!errors.contact)}
              />
            </Field>
            <Field label="Phone" id="phone" optionalMark>
              <Input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={data.phone}
                onChange={(e) => update("phone", e.target.value)}
                onInput={(e) => update("phone", e.currentTarget.value)}
                aria-invalid={attempted && !!errors.contact}
              />
            </Field>
          </div>
          <ErrorText id="contact-error">{attempted ? errors.contact : undefined}</ErrorText>
          <SelectField
            label="Preferred contact method"
            id="contact"
            value={data.contact}
            onChange={(e) => update("contact", e.target.value)}
            options={[
              ["email", "Email"],
              ["phone", "Phone"],
              ["either", "Either is fine"],
            ]}
          />
          <Field label="Notes (optional)" id="notes">
            <Textarea
              id="notes"
              name="notes"
              maxLength={500}
              value={data.notes}
              onChange={(e) => update("notes", e.target.value)}
            />
            <p className="text-right text-xs text-muted-foreground">{data.notes.length}/500</p>
          </Field>
          <div>
            <label className="flex items-start gap-3 text-sm leading-6" htmlFor="consent">
              <input
                id="consent"
                name="consent"
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-primary"
                checked={data.consent}
                onChange={(e) => update("consent", e.target.checked)}
                aria-describedby={attempted && errors.consent ? "consent-error" : undefined}
                aria-invalid={attempted && !!errors.consent}
              />
              <span>
                I understand that a listed provider may contact me directly about this request.{" "}
                <span className="font-bold">Required</span>
              </span>
            </label>
            <ErrorText id="consent-error">{attempted ? errors.consent : undefined}</ErrorText>
          </div>
        </fieldset>
      )}

      {failed && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-destructive bg-destructive/10 p-4 text-sm font-semibold text-destructive"
        >
          {failed}
        </p>
      )}

      <div className="mt-9 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {step > 1 ? (
          <Button type="button" variant="outline" onClick={() => setStep((value) => value - 1)}>
            <ArrowLeft /> Back
          </Button>
        ) : (
          <span />
        )}
        {step < 3 ? (
          <Button key="quote-continue" type="button" onClick={next}>
            Continue <ArrowRight />
          </Button>
        ) : (
          <Button key="quote-submit" type="submit" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" /> Sending request
              </>
            ) : (
              <>
                <CheckCircle2 /> Submit free request
              </>
            )}
          </Button>
        )}
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        No payment or account is required. Do not include a street address or payment details.
      </p>
      {attempted && Object.keys(errors).length > 0 && (
        <p className="mt-2 text-center text-sm font-semibold text-destructive" aria-live="polite">
          Please fix the highlighted fields above.
        </p>
      )}
    </form>
  );
}

/**
 * A labelled field, with room always reserved for its error line.
 *
 * The reserved space is what stops a validation message from shifting the fields below it, which was
 * the cause of the form appearing to change alignment when Continue was pressed.
 */
function Field({
  label,
  id,
  error,
  requiredMark,
  optionalMark,
  children,
}: {
  label: string;
  id: string;
  error?: string | undefined;
  requiredMark?: boolean;
  optionalMark?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={fieldClass}>
      <label htmlFor={id} className={labelClass}>
        {label}
        {requiredMark ? <span className="font-normal text-muted-foreground"> (required)</span> : null}
        {optionalMark ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
      </label>
      {children}
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}

function SelectField({
  label,
  id,
  options,
  error,
  ...props
}: {
  label: string;
  id: string;
  options: string[][];
  error?: string | undefined;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} id={id} error={error}>
      <select id={id} className={selectClass} aria-invalid={!!error} {...props}>
        {options.map(([value, text]) => (
          <option key={`${id}-${value}`} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function SimpleForm({ kind }: { kind: "contact" | "correction" | "privacy" }) {
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  if (sent)
    return (
      <div className="rounded-lg border bg-brand-soft p-7">
        <h2 className="text-xl font-extrabold">Request received</h2>
        <p className="mt-2 leading-7 text-muted-foreground">
          Thank you. This demo stored no data, but the form is ready to connect to the future
          service.
        </p>
      </div>
    );
  return (
    <form
      className="grid gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        setSent(true);
      }}
    >
      <Field label="Name" id={`${kind}-name`}>
        <Input id={`${kind}-name`} required />
      </Field>
      <Field label="Email" id={`${kind}-email`}>
        <Input
          id={`${kind}-email`}
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      {kind === "privacy" && (
        <SelectField
          label="Request type"
          id="request-type"
          required
          options={[
            ["", "Select a request"],
            ["access", "Access my data"],
            ["correct", "Correct my data"],
            ["delete", "Delete my data"],
          ]}
        />
      )}
      {kind === "correction" && (
        <SelectField
          label="What needs correcting?"
          id="correction-type"
          required
          options={[
            ["", "Select an area"],
            ["name", "Company name"],
            ["coverage", "Coverage area"],
            ["sizes", "Dumpster sizes"],
            ["other", "Other"],
          ]}
        />
      )}
      <Field label={kind === "contact" ? "Message" : "Details"} id={`${kind}-message`}>
        <Textarea
          id={`${kind}-message`}
          required
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
      <Button type="submit">Send {kind === "contact" ? "message" : "request"}</Button>
    </form>
  );
}
