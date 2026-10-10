// Reconciling browser autofill with controlled React inputs.
//
// Every form on this site is fully controlled: the value a field shows comes from component state
// and is only ever updated by `onChange`. A fill that does not dispatch a change event -- which is
// how several browser autofill paths, password managers and form-filling extensions write -- leaves
// the DOM showing text while state is still empty. Two things then go wrong at once:
//
//   1. validation runs against the EMPTY state and reports "Enter your name" over a field the
//      visitor can plainly see is filled in, and
//   2. the next controlled re-render writes state back into the DOM, so the visible text disappears.
//
// That was BUG-076 / BUG-083. The quote form's contact step is the worst case: those inputs are not
// even in the DOM when the hook first mounts (step 1), so a later Chrome fill never reached state
// and the red "Enter at least an email address or phone number" stayed up over yellow autofill.
//
// The fix is to treat the DOM as the authority. `readFormFields` reads the real values; call sites
// merge them into state before validating. `useAutofillSync` listens for input/change/animation
// for the life of the form, not just three timeouts after mount.

import { useEffect, type RefObject } from "react";

/**
 * Every value a form currently holds, keyed by element id.
 *
 * Checkboxes are stored as "1" / "" so a fill of a required tick (the quote consent box) is
 * visible to reconcile the same way text is. Radios are skipped: the quote form does not use them.
 */
export function readFormFields(form: HTMLFormElement | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!form) return out;
  const controls = form.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >("input[id], select[id], textarea[id]");
  for (const el of controls) {
    if (el instanceof HTMLInputElement && el.type === "radio") continue;
    if (el instanceof HTMLInputElement && el.type === "checkbox") {
      out[el.id] = el.checked ? "1" : "";
      continue;
    }
    out[el.id] = el.value;
  }
  return out;
}

/**
 * Call `apply` whenever the form's real field values may have changed without React noticing.
 *
 * Mount timers catch a fill that lands before handlers attach. `input` / `change` catch a fill
 * that arrives later (Chrome often writes without `change` but does fire `input`). Chromium's
 * autofill yellow background is an animation, so `animationstart` is a third path.
 */
export function useAutofillSync(
  formRef: RefObject<HTMLFormElement | null>,
  apply: (fields: Record<string, string>) => void,
): void {
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const run = () => apply(readFormFields(form));
    const timers = [0, 150, 600, 1500].map((ms) => window.setTimeout(run, ms));
    const onEvent = () => run();
    form.addEventListener("input", onEvent, true);
    form.addEventListener("change", onEvent, true);
    form.addEventListener("animationstart", onEvent, true);
    return () => {
      for (const id of timers) window.clearTimeout(id);
      form.removeEventListener("input", onEvent, true);
      form.removeEventListener("change", onEvent, true);
      form.removeEventListener("animationstart", onEvent, true);
    };
  }, [formRef, apply]);
}
