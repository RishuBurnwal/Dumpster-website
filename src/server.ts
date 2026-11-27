import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { handleApi } from "./server/api/router";
import { boundToken, parseCookies, sealCookie } from "./server/http";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function carry(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", sealCookie(boundToken(parseCookies(request)), 30 * 24 * 3600));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      // API first: /api/v1/* is served by the identity/directory backend (T03+).
      // Everything else falls through to the TanStack SSR handler.
      const url = new URL(request.url);
      const pathname = url.pathname;
      if (pathname === "/api/v1" || pathname.startsWith("/api/v1/")) {
        return await handleApi(request);
      }

      // /search is no longer a page of its own: the search box and its results live on the home page.
      // Answering the redirect HERE, before rendering, means it works with JavaScript disabled and for
      // crawlers -- the client-side redirect it replaces only ran after the bundle loaded, which is why
      // the page appeared to hang on "Taking you to the search..." and lost the query.
      //
      // The query rides across in the URL, NOT in session storage: storage is a client concept, and a
      // server redirect cannot write it. The home page reads ?q= on arrival and clears the bar.
      if (pathname === "/search" || pathname === "/search/") {
        const target = new URL("/", url);
        // Only forward the parameters this route has ever accepted, so a crafted link cannot smuggle
        // arbitrary keys into the home page's URL.
        for (const key of ["q", "zip", "size"]) {
          const value = url.searchParams.get(key);
          if (value) target.searchParams.set(key, value);
        }
        return carry(
          request,
          new Response(null, {
            status: 308,
            headers: { location: target.pathname + target.search },
          }),
        );
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return carry(request, await normalizeCatastrophicSsrResponse(response));
    } catch (error) {
      console.error(error);
      return carry(
        request,
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
    }
  },
};
