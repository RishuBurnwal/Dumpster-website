// Quote requests, from the browser to the API.
//
// The reference the visitor is shown comes back from the server rather than being invented here: it
// has to match a stored row, or the number they read out to us will match nothing.

export type QuoteRequestInput = {
  zip: string;
  project: string;
  debris: string;
  size: string;
  timing: string;
  /** "YYYY-MM-DD", or "" when the visitor picked no date. */
  date: string;
  days: string;
  name: string;
  email: string;
  phone: string;
  contact: string;
  notes: string;
  /** Slug of the company the request was started from, or "". */
  company: string;
};

export type QuoteRequestResult = {
  /** The public reference shown on the thank-you page. */
  reference: string;
};

/**
 * Submit a quote request.
 *
 * Throws on any non-success answer so the caller can keep the visitor's answers on screen instead of
 * navigating away from a form that was never stored.
 */
export async function createQuoteRequest(input: QuoteRequestInput): Promise<QuoteRequestResult> {
  const res = await fetch("/api/v1/leads", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const message = await res
      .json()
      .then((body: { error?: { message?: string } }) => body.error?.message)
      .catch(() => undefined);
    throw new Error(message ?? `Request failed (${res.status})`);
  }

  const body = (await res.json()) as { data?: { reference?: string } };
  const reference = body.data?.reference;
  if (!reference) throw new Error("The server did not return a reference.");
  return { reference };
}
