import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SiteShell } from "@/components/site/site-shell";
import { DirectorySearchBar } from "@/components/site/directory-search-bar";
import { CustomerProvider } from "@/lib/customer-context";
import { WhoamiProvider } from "@/lib/whoami-context";
import { reportError } from "@/lib/error-reporting";
import { loadDirectoryStates } from "@/lib/directory.server";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  useEffect(() => {
    document.title = "Page not found — Yard Relay";
  }, []);
  return (
    <div className="site-container py-16 text-center sm:py-24">
      <p className="text-sm font-extrabold uppercase text-primary">404 / Page not found</p>
      <h1 className="mt-4 text-5xl font-extrabold">We couldn’t find that page.</h1>
      <p className="mx-auto mt-5 max-w-lg text-lg text-muted-foreground">
        The address may have changed, or the page may no longer exist. Search a ZIP, city, or
        state, or head home.
      </p>
      <div className="mx-auto mt-8 max-w-3xl text-left">
        <DirectorySearchBar id="not-found-search" />
      </div>
      <Button asChild className="mt-8">
        <Link to="/">Back to home</Link>
      </Button>
    </div>
  );
}
function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => reportError(error, { boundary: "tanstack_root_error_component" }), [error]);
  return (
    <div className="site-container py-24 text-center">
      <p className="text-sm font-extrabold uppercase text-primary">Something went wrong</p>
      <h1 className="mt-4 text-5xl font-extrabold">This page didn’t load.</h1>
      <p className="mx-auto mt-5 max-w-lg text-lg text-muted-foreground">
        Try again, or return home and continue from there.
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <Button
          onClick={() => {
            router.invalidate();
            reset();
          }}
        >
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link to="/">Go home</Link>
        </Button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async () => {
    try {
      return { states: await loadDirectoryStates() };
    } catch {
      return { states: [] };
    }
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "author", content: "Yard Relay" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&family=Oswald:wght@500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", href: "/favicon-192.png?v=3", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=3", sizes: "180x180" },
      {
        rel: "preload",
        href: "/assets/images/yard-relay-logo.png?v=3",
        as: "image",
        type: "image/png",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});
function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <CustomerProvider>
        <WhoamiProvider>
          <SiteShell>
            <Outlet />
          </SiteShell>
        </WhoamiProvider>
      </CustomerProvider>
    </QueryClientProvider>
  );
}
